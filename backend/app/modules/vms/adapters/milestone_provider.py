"""
MilestoneProvider — Full Milestone XProtect VMS Integration.
============================================================
Implements the :class:`VMSProvider` interface using the Milestone
XProtect REST API (v1 / v2).

Design rules (enforced here):
    - No hardcoded host / port / user / password.
      Everything comes from the database-driven ``VMSConfiguration``
      row passed by :class:`VMSProviderFactory`.
    - Endpoint URLs are NEVER stored; they are generated on every
      call via :class:`MilestoneClient`.endpoint().
    - The browser NEVER receives Milestone tokens.  WebRTC methods
      return only { sessionId, offerSDP, iceServers }.
    - i2V behaviour is NOT modified.

Signalling pipeline (Phase 4 — WebRTC):
    Browser
      ↓  POST /api/vms/cameras/{id}/live       (FastAPI proxy)
      ↓  MilestoneProvider.get_live_stream()
      ↓  POST /API/{v}/webRTC/session           (Milestone API GW)
      ↓  Returns { sessionId, offerSDP, iceServers }  → browser
    Browser → SDP answer
      ↓  PATCH /api/vms/cameras/{id}/webrtc/answer
      ↓  MilestoneProvider.patch_webrtc_answer()
      ↓  PATCH /API/{v}/webRTC/session          (Milestone API GW)
    Browser → ICE candidates
      ↓  POST /api/vms/cameras/{id}/webrtc/ice
      ↓  MilestoneProvider.post_ice_candidates()
      ↓  POST /API/{v}/webRTC/iceCandidates     (Milestone API GW)

PTZ (Phase 6):
    REST only (no DataChannel until streaming is stable).
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone, timedelta
from typing import Any, Optional
from fastapi import HTTPException

from .provider import VMSProvider
from .milestone_client import (
    MilestoneClient,
    MilestoneClientError,
    MilestoneConnectionError,
    MilestoneAuthError,
    MilestoneAPIError,
)

logger = logging.getLogger(__name__)


class MilestoneProvider(VMSProvider):
    """
    Milestone XProtect VMS integration provider.

    Supports:
    - XProtect Corporate
    - XProtect Expert
    - XProtect Professional+
    - XProtect Essential+

    All provider state lives in :class:`MilestoneClient`.
    This class only orchestrates calls and maps data shapes.
    """

    provider_name = "milestone"

    def __init__(
        self,
        host: str,
        username: str,
        password: str,
        api_version: str = "v1",
        client_id: str = "GrantValidatorClient",
        verify_ssl: bool = True,
        timeout: int = 30,
        retry_count: int = 3,
        retry_delay: int = 1,
    ) -> None:
        """
        Initialise the Milestone provider.

        Parameters
        ----------
        host:
            Full origin including protocol and port, e.g.
            ``https://milestone-server:443``.  Built by the factory
            from the ``VMSConfiguration`` row — never passed raw.
        username / password:
            Milestone credentials (password is already decrypted by
            the factory).
        api_version:
            XProtect REST API version (``config.api_version`` from DB,
            default ``"v1"``).
        client_id:
            OAuth2 client_id — defaults to ``"GrantValidatorClient"``.
            Configurable via ``config.client_id`` (DB field added in
            the migration for this integration).
        verify_ssl / timeout / retry_count / retry_delay:
            Connection parameters from the ``VMSConfiguration`` row.
        """
        self._client = MilestoneClient(
            base_url=host,
            username=username,
            password=password,
            api_version=api_version,
            client_id=client_id,
            verify_ssl=verify_ssl,
            timeout=timeout,
        )
        self._retry_count = retry_count
        self._retry_delay = retry_delay

        logger.info(
            "[MilestoneProvider] Initialised: host=%s api_version=%s",
            host,
            api_version,
        )

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    async def connect(self) -> bool:
        """Verify connectivity and credentials."""
        try:
            await self._client.authenticate()
            logger.info("[MilestoneProvider] Connection verified")
            return True
        except MilestoneClientError as exc:
            logger.error("[MilestoneProvider] connect() failed: %s", exc)
            return False

    async def close(self) -> None:
        """Release the shared httpx client."""
        await self._client.close()

    # ── Camera Management ─────────────────────────────────────────────────────

    async def get_cameras(self) -> list[dict]:
        """
        List all cameras known to Milestone.

        Calls: GET /API/{v}/cameras
        """
        try:
            data = await self._client.get(self._client.endpoint("cameras"))
            return [self._map_camera(c) for c in self._extract_list(data, "array")]
        except MilestoneClientError as exc:
            logger.error("[MilestoneProvider] get_cameras failed: %s", exc)
            return []

    async def get_cameras_with_details(self) -> list[dict]:
        """
        Same as get_cameras for Milestone — the standard cameras endpoint
        already returns stream-capable metadata.  No secondary enrichment
        endpoint is required.
        """
        return await self.get_cameras()

    async def get_camera(self, camera_id: str) -> Optional[dict]:
        """
        Get a single camera.

        Calls: GET /API/{v}/cameras/{id}
        """
        try:
            data = await self._client.get(
                self._client.camera_endpoint("camera", camera_id)
            )
            if isinstance(data, dict):
                return self._map_camera(data)
            # Some deployments return a list for a single-camera response
            items = self._extract_list(data, "array")
            return self._map_camera(items[0]) if items else None
        except MilestoneAPIError as exc:
            if exc.status_code == 404:
                return None
            logger.error("[MilestoneProvider] get_camera(%s) failed: %s", camera_id, exc)
            return None
        except MilestoneClientError as exc:
            logger.error("[MilestoneProvider] get_camera(%s) failed: %s", camera_id, exc)
            return None

    async def get_camera_status(self, camera_id: str) -> dict:
        """
        Get real-time camera status.

        Calls: GET /API/{v}/cameras/{id}/status
        """
        try:
            data = await self._client.get(
                self._client.camera_endpoint("camera_status", camera_id)
            )
            return self._map_camera_status(camera_id, data)
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] get_camera_status(%s) failed: %s", camera_id, exc
            )
            return {
                "camera_id": camera_id,
                "status": "unknown",
                "is_recording": False,
                "is_connected": False,
            }

    # ── Live Streaming (WebRTC Signalling) ────────────────────────────────────

    async def get_live_stream(self, camera_id: str) -> dict:
        """
        Start a WebRTC session for a camera and return the signalling
        parameters the browser needs.

        The browser NEVER receives a Milestone token.  FastAPI acts as a
        pure signalling proxy between the browser and the Milestone API
        Gateway.

        Calls: POST /API/{v}/webRTC/session
        Body:  { "cameraId": camera_id }

        Milestone response shape
        -----------------------
        Milestone wraps the SDP inside a JSON object stored as a *string*
        value of the ``offerSDP`` key::

            {
              "sessionId": "...",
              "offerSDP":  "{\"type\":\"offer\",\"sdp\":\"v=0\\r\\no=...\"}"
            }

        The ``offerSDP`` value is a JSON-encoded RTCSessionDescription object,
        not a raw SDP string.  ``_unwrap_sdp`` decodes it and returns only the
        inner ``sdp`` text, which is what ``RTCPeerConnection.setRemoteDescription``
        expects.

        Returns:
            {
              "provider":    "milestone",
              "camera_id":   str,
              "session_id":  str,
              "offer_sdp":   str,   ← raw SDP text starting with "v=0"
              "ice_servers": list[dict],
              "protocol":    "WebRTC",
            }
        """
        try:
            body = {"cameraId": camera_id}
            data = await self._client.post(
                self._client.endpoint("webrtc_session"),
                json=body,
            )

            session_id = (
                data.get("sessionId")
                or data.get("session_id")
                or data.get("SessionId", "")
            )

            # offerSDP may be:
            #   (a) a raw SDP string — already starts with "v=0"
            #   (b) a JSON-encoded RTCSessionDescription string —
            #       {"type":"offer","sdp":"v=0\r\n..."}
            # _unwrap_sdp handles both cases and always returns plain SDP text.
            raw_offer = (
                data.get("offerSDP")
                or data.get("offer_sdp")
                or data.get("sdp", "")
            )
            offer_sdp = self._unwrap_sdp(raw_offer)

            ice_servers = data.get("iceServers") or data.get("ice_servers") or []

            logger.info(
                "[MilestoneProvider] WebRTC session created: camera=%s session=%s "
                "sdp_starts_correctly=%s",
                camera_id,
                session_id,
                offer_sdp.startswith("v="),
            )

            return {
                "provider": self.provider_name,
                "camera_id": camera_id,
                "session_id": session_id,
                "offer_sdp": offer_sdp,
                "ice_servers": ice_servers,
                "protocol": "WebRTC",
                # Compatibility shim: VideoPlayer reads stream_url for i2V;
                # for Milestone this is deliberately empty.
                "stream_url": None,
            }

        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] get_live_stream(%s) failed: %s", camera_id, exc
            )
            raise

    async def patch_webrtc_answer(
        self,
        session_id: str,
        answer_sdp: str,
    ) -> dict:
        """
        Forward the browser's SDP answer to the Milestone API Gateway.

        The browser provides a raw SDP string (``answer.sdp`` from
        ``RTCPeerConnection.createAnswer()``).  Milestone's PATCH endpoint
        expects ``answerSDP`` to be a JSON-encoded RTCSessionDescription
        object — the inverse of the wrapping Milestone applies to its own
        offerSDP::

            answerSDP = '{"type":"answer","sdp":"v=0\\r\\no=...\\r\\n..."}'

        ``_wrap_sdp`` performs this serialisation.

        Calls: PATCH /API/{v}/webRTC/session/{session_id}
        Body:  { "answerSDP": str }

        Returns the Milestone response (may be empty / 204).
        """
        try:
            answer_description = answer_sdp.strip()
            if not answer_description.startswith("{"):
                answer_description = self._wrap_sdp("answer", answer_description)
            body = {
                "answerSDP": answer_description,
            }
            data = await self._client.patch(
                f"{self._client.endpoint('webrtc_session')}/{session_id}",
                json=body,
            )
            logger.debug(
                "[MilestoneProvider] PATCH WebRTC answer: session=%s", session_id
            )
            return data or {"status": "ok"}
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] patch_webrtc_answer(%s) failed: %s",
                session_id,
                exc,
            )
            raise

    async def post_ice_candidates(
        self,
        session_id: str,
        candidates: list[dict],
    ) -> dict:
        """
        Forward ICE candidates from browser to Milestone API Gateway.

        Calls: POST /API/{v}/webRTC/iceCandidates/{session_id}
        Body:  { "candidates": list[str] }

        Returns the Milestone response (may be empty / 204).
        """
        try:
            normalized_candidates = []
            for candidate in candidates:
                if isinstance(candidate, dict):
                    candidate_value = candidate.get("candidate")
                    if isinstance(candidate_value, str):
                        if candidate_value.startswith("candidate:"):
                            normalized_candidates.append(candidate_value)
                        else:
                            normalized_candidates.append(f"candidate:{candidate_value}")
                elif isinstance(candidate, str):
                    normalized_candidates.append(candidate)

            body = {"candidates": normalized_candidates}
            data = await self._client.post(
                f"{self._client.endpoint('webrtc_ice')}/{session_id}",
                json=body,
            )
            logger.debug(
                "[MilestoneProvider] POST ICE candidates: session=%s count=%d",
                session_id,
                len(normalized_candidates),
            )
            return data or {"status": "ok"}
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] post_ice_candidates(%s) failed: %s",
                session_id,
                exc,
            )
            raise

    async def get_ice_candidates(self, session_id: str) -> list[dict]:
        """
        Poll Milestone for ICE candidates it has gathered.

        Calls: GET /API/{v}/webRTC/iceCandidates/{session_id}
        """
        try:
            data = await self._client.get(
                f"{self._client.endpoint('webrtc_ice')}/{session_id}",
            )
            if isinstance(data, list):
                return data
            if isinstance(data, dict):
                return data.get("iceCandidates", data.get("ice_candidates", []))
            return []
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] get_ice_candidates(%s) failed: %s",
                session_id,
                exc,
            )
            return []

    # ── Recordings ────────────────────────────────────────────────────────────

    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        """
        Milestone XProtect REST API does not provide a REST sequences endpoint.
        Playback is time-based via WebRTC session (playbackTimeNode).
        """
        logger.info(
            "[MilestoneProvider] get_recordings called for camera_id=%s. "
            "Milestone uses time-based WebRTC playback; returning empty sequence list.",
            camera_id,
        )
        return []

    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        speed: float = 1.0,
        skip_gaps: bool = True,
    ) -> dict:
        """
        Start a WebRTC playback session for a camera at a specific timestamp.

        Calls: POST /API/{v}/webRTC/session
        Body:
            {
              "cameraId": camera_id,
              "includeAudio": false,
              "playbackTimeNode": {
                "playbackTime": "YYYY-MM-DDTHH:mm:ss.sssZ",
                "skipGaps": true,
                "speed": 1.0
              }
            }
        """
        try:
            body = {
                "cameraId": camera_id,
                "includeAudio": False,
                "playbackTimeNode": {
                    "playbackTime": self._milestone_timestamp(start),
                    "skipGaps": skip_gaps,
                    "speed": speed,
                },
            }

            data = await self._client.post(
                self._client.endpoint("webrtc_session"),
                json=body,
            )

            session_id = (
                data.get("sessionId")
                or data.get("session_id")
                or data.get("SessionId", "")
            )

            raw_offer = (
                data.get("offerSDP")
                or data.get("offer_sdp")
                or data.get("sdp", "")
            )
            offer_sdp = self._unwrap_sdp(raw_offer)
            ice_servers = data.get("iceServers") or data.get("ice_servers") or []

            logger.info(
                "[MilestoneProvider] WebRTC playback session created: camera=%s session=%s time=%s",
                camera_id,
                session_id,
                start.isoformat(),
            )

            playback_time_node = data.get("playbackTimeNode") or {}
            playback_time = (
                playback_time_node.get("playbackTime")
                if isinstance(playback_time_node, dict)
                else None
            )

            return {
                "provider": self.provider_name,
                "camera_id": camera_id,
                "session_id": session_id,
                "offer_sdp": offer_sdp,
                "ice_servers": ice_servers,
                "protocol": "WebRTC",
                "playback_url": "",
                "start": start.isoformat(),
                "end": end.isoformat(),
                "playback_time": playback_time or self._milestone_timestamp(start),
            }

        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] get_playback_url(%s) failed: %s", camera_id, exc
            )
            raise

    @staticmethod
    def _milestone_timestamp(dt: datetime) -> str:
        """Return the fixed-width ISO 8601 UTC timestamp format required by Milestone."""
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(timezone.utc)
        return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")

    @staticmethod
    def _timespan(hours: int) -> str:
        days, remaining_hours = divmod(hours, 24)
        return f"{days}.{remaining_hours:02}:00:00" if days else f"{remaining_hours:02}:00:00"

    @staticmethod
    def _extract_list(data: Any, key: str = "array") -> list[dict]:
        if isinstance(data, list):
            return data
        if isinstance(data, dict):
            val = data.get(key)
            if isinstance(val, list):
                return val
            for alt_key in ("array", "items", "result"):
                if isinstance(data.get(alt_key), list):
                    return data[alt_key]
        return []

    def _handle_milestone_error(
        self,
        operation: str,
        endpoint: str,
        exc: Exception,
        camera_id: Optional[str] = None,
    ) -> None:
        status_code = getattr(exc, "status_code", 502) or 502
        body = getattr(exc, "body", None) or str(exc)
        logger.error(
            "[MilestoneProvider] %s FAILED | status=%s | endpoint=%s | camera_id=%s | body=%s",
            operation,
            status_code,
            endpoint,
            camera_id or "N/A",
            body,
        )
        raise HTTPException(
            status_code=status_code if status_code in (400, 401, 403, 404, 409, 500, 502) else 502,
            detail=f"Milestone bookmark {operation} failed: {status_code} {body}",
        )

    # ── Bookmarks ─────────────────────────────────────────────────────────────

    async def search_bookmarks(
        self,
        hours: int = 24,
        camera_id: Optional[str] = None,
    ) -> list[dict]:
        """
        Search bookmarks in Milestone XProtect.
        Calls: POST /api/rest/{v}/bookmarks?task=searchTime
        """
        endpoint = self._client.endpoint("bookmarks")
        try:
            now = datetime.now(timezone.utc)
            from_time = now - timedelta(hours=hours)
            query_body = {
                "time": self._milestone_timestamp(from_time),
                "timeLimit": self._timespan(hours),
                "countLimit": 500,
                "kinds": [],
                "resourceTypes": ["cameras"],
                "searchText": "",
                "searchUser": True,
                "searchHeader": True,
                "searchDescription": True,
                "searchReference": True,
                "users": [],
                "headerContains": "",
                "descriptionContains": "",
                "fromTime": self._milestone_timestamp(from_time),
                "toTime": self._milestone_timestamp(now),
            }
            data = await self._client.post(
                endpoint,
                params={"task": "searchTime"},
                json=query_body,
            )
        except MilestoneClientError as exc:
            self._handle_milestone_error("search", endpoint, exc, camera_id=camera_id)
        except Exception as exc:
            logger.error("[MilestoneProvider] search unexpected error: %s", exc)
            raise

        bookmarks = []
        for item in self._extract_list(data, "array"):
            if not isinstance(item, dict):
                continue
            relations = item.get("relations") if isinstance(item.get("relations"), dict) else {}
            self_rel = relations.get("self") if isinstance(relations.get("self"), dict) else {}
            device_path = item.get("devicePath") if isinstance(item.get("devicePath"), dict) else {}
            bookmark_id = str(self_rel.get("id") or item.get("id") or "")
            cam_guid = str(device_path.get("id") or "")
            if camera_id and cam_guid != camera_id:
                continue
            if bookmark_id:
                bookmarks.append({
                    "id": bookmark_id,
                    "reference": item.get("reference") or "",
                    "header": item.get("header") or "Bookmark",
                    "description": item.get("description") or "",
                    "time_begin": item.get("timeBegin") or "",
                    "time_end": item.get("timeEnd") or "",
                    "time_triggered": item.get("timeTriggered") or "",
                    "camera_id": cam_guid,
                    "camera_name": item.get("deviceName"),
                    "user": item.get("user"),
                })
        return bookmarks

    async def create_bookmark(
        self,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
        user: Optional[str] = None,
    ) -> dict:
        """
        Create a bookmark in Milestone XProtect.
        Calls: POST /api/rest/{v}/bookmarks
        """
        endpoint = self._client.endpoint("bookmarks")
        body = {
            "header": header,
            "description": description,
            "timeBegin": self._milestone_timestamp(time_begin),
            "timeEnd": self._milestone_timestamp(time_end),
            "timeTriggered": self._milestone_timestamp(time_triggered),
            "reference": "",
            "devicePath": {"type": "cameras", "id": camera_id},
        }
        try:
            res = await self._client.post(
                endpoint,
                json=body,
            )
        except MilestoneClientError as exc:
            self._handle_milestone_error("creation", endpoint, exc, camera_id=camera_id)
        except Exception as exc:
            logger.error("[MilestoneProvider] create_bookmark unexpected error: %s", exc)
            raise

        res_data = res.get("result", res) if isinstance(res, dict) else {}
        relations = res_data.get("relations") if isinstance(res_data.get("relations"), dict) else {}
        self_rel = relations.get("self") if isinstance(relations.get("self"), dict) else {}
        bookmark_id = str(self_rel.get("id") or res_data.get("id") or "")
        ref_num = str(res_data.get("reference") or "")

        return {
            "id": bookmark_id,
            "reference": ref_num,
            "header": res_data.get("header") or header,
            "description": res_data.get("description") or description,
            "time_begin": res_data.get("timeBegin") or self._milestone_timestamp(time_begin),
            "time_end": res_data.get("timeEnd") or self._milestone_timestamp(time_end),
            "time_triggered": res_data.get("timeTriggered") or self._milestone_timestamp(time_triggered),
            "camera_id": camera_id,
            "user": user or res_data.get("user"),
        }

    async def update_bookmark(
        self,
        bookmark_id: str,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
    ) -> dict:
        """
        Update a bookmark in Milestone XProtect.
        Calls: PATCH /api/rest/{v}/bookmarks/{bookmark_id}
        """
        endpoint = f"{self._client.endpoint('bookmarks')}/{bookmark_id}"
        body = {
            "header": header,
            "description": description,
            "timeBegin": self._milestone_timestamp(time_begin),
            "timeEnd": self._milestone_timestamp(time_end),
            "timeTriggered": self._milestone_timestamp(time_triggered),
            "devicePath": {"type": "cameras", "id": camera_id},
        }
        try:
            res = await self._client.patch(
                endpoint,
                json=body,
            )
        except MilestoneClientError as exc:
            self._handle_milestone_error("update", endpoint, exc, camera_id=camera_id)
        except Exception as exc:
            logger.error("[MilestoneProvider] update_bookmark unexpected error: %s", exc)
            raise

        res_data = res.get("result", res) if isinstance(res, dict) else {}
        return {
            "id": bookmark_id,
            "reference": str(res_data.get("reference") or ""),
            "header": res_data.get("header") or header,
            "description": res_data.get("description") or description,
            "time_begin": res_data.get("timeBegin") or self._milestone_timestamp(time_begin),
            "time_end": res_data.get("timeEnd") or self._milestone_timestamp(time_end),
            "time_triggered": res_data.get("timeTriggered") or self._milestone_timestamp(time_triggered),
            "camera_id": camera_id,
        }

    async def delete_bookmark(self, bookmark_id: str) -> None:
        """
        Delete a bookmark in Milestone XProtect.
        Calls: DELETE /api/rest/{v}/bookmarks/{bookmark_id}
        """
        endpoint = f"{self._client.endpoint('bookmarks')}/{bookmark_id}"
        try:
            await self._client.delete(endpoint)
        except MilestoneClientError as exc:
            self._handle_milestone_error("deletion", endpoint, exc)
        except Exception as exc:
            logger.error("[MilestoneProvider] delete_bookmark unexpected error: %s", exc)
            raise



    # ── PTZ ───────────────────────────────────────────────────────────────────

    async def ptz(self, camera_id: str, action: str, **kwargs: Any) -> dict:
        """
        Execute a PTZ command.

        Supported actions:
            move        → POST /ptz/cameras/{id}/relative
            absolute    → POST /ptz/cameras/{id}/absolute
            stop        → POST /ptz/cameras/{id}/stop
            home        → POST /ptz/cameras/{id}/home
            preset      → POST /ptz/cameras/{id}/presets/{preset_id}/recall
            up / down / left / right / zoom-in / zoom-out → aliases for move
        """
        # Normalise directional shorthands to "move"
        _MOVE_ALIASES = {
            "up":       {"tilt": 1.0,  "pan": 0.0},
            "down":     {"tilt": -1.0, "pan": 0.0},
            "left":     {"pan": -1.0,  "tilt": 0.0},
            "right":    {"pan": 1.0,   "tilt": 0.0},
            "up-left":  {"pan": -0.7,  "tilt": 0.7},
            "up-right": {"pan": 0.7,   "tilt": 0.7},
            "down-left":{"pan": -0.7,  "tilt": -0.7},
            "down-right":{"pan": 0.7,  "tilt": -0.7},
            "zoom-in":  {"zoom": 1.0},
            "zoom-out": {"zoom": -1.0},
        }

        try:
            if action in _MOVE_ALIASES:
                body = dict(_MOVE_ALIASES[action])
                speed = kwargs.get("speed")
                if speed is not None:
                    body = {k: v * speed for k, v in body.items()}
                body.update({k: v for k, v in kwargs.items() if k in ("pan", "tilt", "zoom")})
                await self._client.post(
                    self._client.camera_endpoint("ptz_move", camera_id),
                    json=body,
                )
            elif action == "move":
                body = {
                    "pan": kwargs.get("pan", 0.0),
                    "tilt": kwargs.get("tilt", 0.0),
                    "zoom": kwargs.get("zoom", 0.0),
                }
                await self._client.post(
                    self._client.camera_endpoint("ptz_move", camera_id),
                    json=body,
                )
            elif action == "absolute":
                body = {
                    "pan": kwargs.get("pan", 0.0),
                    "tilt": kwargs.get("tilt", 0.0),
                    "zoom": kwargs.get("zoom", 0.0),
                }
                await self._client.post(
                    self._client.camera_endpoint("ptz_abs", camera_id),
                    json=body,
                )
            elif action in ("stop", "zoom-stop"):
                await self._client.post(
                    self._client.camera_endpoint("ptz_stop", camera_id),
                    json={},
                )
            elif action == "home":
                await self._client.post(
                    self._client.camera_endpoint("ptz_home", camera_id),
                    json={},
                )
            elif action == "preset":
                preset_id = str(kwargs.get("preset_id", ""))
                v = self._client._api_version
                endpoint = (
                    f"/API/{v}/ptz/cameras/{camera_id}/presets"
                    f"/{preset_id}/recall"
                )
                await self._client.post(endpoint, json={})
            else:
                return {
                    "camera_id": camera_id,
                    "action": action,
                    "status": "error",
                    "error": f"Unknown PTZ action: {action}",
                }

            return {"camera_id": camera_id, "action": action, "status": "ok"}

        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] ptz(%s, %s) failed: %s", camera_id, action, exc
            )
            return {
                "camera_id": camera_id,
                "action": action,
                "status": "error",
                "error": str(exc),
            }

    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        """
        Return PTZ presets for a camera.

        Calls: GET /API/{v}/ptz/cameras/{id}/presets
        """
        try:
            data = await self._client.get(
                self._client.camera_endpoint("ptz_presets", camera_id)
            )
            presets = self._extract_list(data, "array")
            return [
                {
                    "id": str(p.get("Id") or p.get("id") or p.get("PresetId", "")),
                    "name": p.get("Name") or p.get("name") or p.get("PresetName", ""),
                    "is_home": bool(p.get("IsHome") or p.get("is_home", False)),
                }
                for p in presets
            ]
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] ptz_get_presets(%s) failed: %s", camera_id, exc
            )
            return []

    # ── Events ────────────────────────────────────────────────────────────────

    async def get_events(self, limit: int = 50) -> list[dict]:
        """
        Retrieve recent alarms / events.

        Calls: GET /API/{v}/alarms?top={limit}
        """
        try:
            data = await self._client.get(
                self._client.endpoint("alarms"),
                params={"top": limit},
            )
            events = self._extract_list(data, "array")
            return [self._map_event(e) for e in events[:limit]]
        except MilestoneClientError as exc:
            logger.error("[MilestoneProvider] get_events failed: %s", exc)
            return []

    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """
        Acknowledge an alarm.

        Calls: PATCH /API/{v}/alarms/{id}
        Body:  { "state": "Acknowledged" }
        """
        v = self._client._api_version
        try:
            await self._client.patch(
                f"/API/{v}/alarms/{event_id}",
                json={"state": "Acknowledged"},
            )
            return {"id": event_id, "acknowledged": True, "by": user_id}
        except MilestoneClientError as exc:
            logger.error(
                "[MilestoneProvider] acknowledge_event(%s) failed: %s", event_id, exc
            )
            return {"id": event_id, "acknowledged": False, "error": str(exc)}

    # ── Health ────────────────────────────────────────────────────────────────

    async def health_check(self) -> dict:
        """
        Return a health summary by listing cameras and recording servers.
        """
        try:
            cameras = await self.get_cameras()
            online = sum(1 for c in cameras if c.get("status") == "online")
            recording = sum(1 for c in cameras if c.get("recording"))

            return {
                "status": "healthy" if online > 0 else ("degraded" if cameras else "critical"),
                "provider": self.provider_name,
                "total_cameras": len(cameras),
                "cameras_online": online,
                "cameras_offline": len(cameras) - online,
                "recording_active": recording,
                "recording_servers": {"status": "online", "count": 1},
                "storage": {"total_tb": 0, "used_tb": 0, "percent": 0},
                "incidents_active": 0,
                "events_unacked": 0,
            }
        except MilestoneClientError as exc:
            logger.error("[MilestoneProvider] health_check failed: %s", exc)
            return {
                "status": "error",
                "provider": self.provider_name,
                "error": str(exc),
            }

    async def get_server_info(self) -> dict:
        """Return non-sensitive server version information."""
        return await self._client.get_server_info()

    # ── Mapping helpers ───────────────────────────────────────────────────────

    @staticmethod
    def _unwrap_sdp(value: str) -> str:
        """
        Extract a raw SDP string from a Milestone SDP value.

        Milestone wraps SDP inside a JSON-encoded RTCSessionDescription
        object stored as a string::

            '{"type":"offer","sdp":"v=0\\r\\no=- ...\\r\\n..."}'

        This method detects whether ``value`` is such a wrapper and, if so,
        returns only the inner ``sdp`` field.  If ``value`` already starts
        with ``"v="`` it is returned unchanged (plain SDP text).

        Args:
            value: The raw string value of ``offerSDP`` from Milestone.

        Returns:
            A plain SDP string beginning with ``"v="``.
        """
        import json as _json

        if not value:
            return value

        stripped = value.strip()

        # Already a plain SDP — nothing to unwrap.
        if stripped.startswith("v="):
            return stripped

        # Attempt to parse as a JSON RTCSessionDescription wrapper.
        if stripped.startswith("{"):
            try:
                parsed = _json.loads(stripped)
                sdp = parsed.get("sdp", "")
                if sdp:
                    logger.debug(
                        "[MilestoneProvider] Unwrapped JSON-encoded SDP: type=%s",
                        parsed.get("type"),
                    )
                    return sdp
            except (_json.JSONDecodeError, Exception):
                pass  # fall through and return value as-is

        return value

    @staticmethod
    def _wrap_sdp(sdp_type: str, sdp: str) -> str:
        """
        Wrap a raw SDP string into a JSON-encoded RTCSessionDescription.

        Milestone expects ``answerSDP`` in the same format it uses for
        ``offerSDP`` — a JSON string whose value is a serialised
        RTCSessionDescription object::

            '{"type":"answer","sdp":"v=0\\r\\no=- ...\\r\\n..."}'

        Args:
            sdp_type: ``"answer"`` or ``"offer"``.
            sdp:      The raw SDP text from the browser.

        Returns:
            A JSON string suitable for the ``answerSDP`` field.
        """
        import json as _json
        return _json.dumps({"type": sdp_type, "sdp": sdp})

    @staticmethod
    def _extract_list(data: Any, hint: str = "array") -> list:
        """
        Normalise Milestone responses to a plain list.

        XProtect may return:
        - A JSON array directly.
        - A JSON object with a key like ``"array"``, ``"cameras"``,
          ``"items"``, ``"data"``, ``"value"``.
        - A JSON object with a single list value (OData pattern).
        """
        if isinstance(data, list):
            return data
        if isinstance(data, dict):
            for key in (hint, "array", "cameras", "items", "data", "value"):
                if key in data and isinstance(data[key], list):
                    return data[key]
            # OData: {"@odata.count": n, "value": [...]}
            if "value" in data:
                return data["value"] if isinstance(data["value"], list) else []
        return []

    @staticmethod
    def _map_camera(data: dict) -> dict:
        """
        Normalise a Milestone camera object to the generic C2 shape.

        The XProtect REST API uses Pascal-case keys in v1; v2 may use
        camel-case. We probe both to stay version-agnostic.
        """
        cam_id = str(
            data.get("Id") or data.get("id") or data.get("CameraId") or ""
        )
        name = (
            data.get("Name") or data.get("name") or data.get("DisplayName")
            or f"Camera {cam_id}"
        )
        # Status
        enabled = data.get("Enabled", data.get("enabled", True))
        connected = data.get("IsConnected", data.get("isConnected", enabled))
        recording = data.get("IsRecording", data.get("isRecording", False))
        ptz = data.get("PtzEnabled", data.get("ptzEnabled", False))
        resolution = data.get("Resolution", data.get("resolution"))
        codec = data.get("Codec", data.get("codec"))
        location_name = (
            data.get("Location", data.get("location"))
            or data.get("Description", data.get("description"))
            or ""
        )

        return {
            "id": cam_id,
            "name": name,
            "group_id": data.get("ParentId") or data.get("parentId"),
            "group_name": data.get("GroupName") or data.get("groupName"),
            "location": location_name,
            "status": "online" if connected else "offline",
            "recording": bool(recording),
            "stream_url": None,  # Milestone uses WebRTC; no RTSP URL exposed
            "resolution": resolution,
            "codec": codec,
            "ptz_capable": bool(ptz),
            "has_audio": bool(
                data.get("AudioEnabled", data.get("audioEnabled", False))
            ),
            "lat": data.get("Latitude") or data.get("latitude"),
            "lon": data.get("Longitude") or data.get("longitude"),
            "is_connected": bool(connected),
            # Provider-specific raw data preserved for debugging
            "milestone_data": data,
        }

    @staticmethod
    def _map_camera_status(camera_id: str, data: Any) -> dict:
        """Normalise a Milestone camera status response."""
        if not isinstance(data, dict):
            return {
                "camera_id": camera_id,
                "status": "unknown",
                "is_recording": False,
                "is_connected": False,
            }
        connected = data.get(
            "IsConnected",
            data.get("isConnected", data.get("Connected", False)),
        )
        recording = data.get(
            "IsRecording",
            data.get("isRecording", data.get("Recording", False)),
        )
        return {
            "camera_id": camera_id,
            "status": "online" if connected else "offline",
            "is_recording": bool(recording),
            "is_connected": bool(connected),
            "last_seen": datetime.now(timezone.utc).isoformat() if connected else None,
        }

    @staticmethod
    def _map_recording(camera_id: str, data: dict) -> dict:
        """Normalise a Milestone recording sequence."""
        seq_id = str(data.get("Id") or data.get("id") or "")
        start = data.get("StartTime") or data.get("startTime") or ""
        end = data.get("EndTime") or data.get("endTime") or ""
        return {
            "id": seq_id,
            "camera_id": camera_id,
            "start": start,
            "end": end,
            "has_motion": bool(
                data.get("HasMotion", data.get("hasMotion", False))
            ),
        }

    @staticmethod
    def _map_event(data: dict) -> dict:
        """Normalise a Milestone alarm / event into the standard C2 event dict."""
        event_id = str(data.get("id") or data.get("Id") or data.get("localId") or "")

        # 1. State & Acknowledged
        state_val = data.get("state") or data.get("State") or {}
        if isinstance(state_val, dict):
            state_name = str(state_val.get("name") or "").lower()
        else:
            state_name = str(state_val).lower()
        acknowledged = state_name in ("acknowledged", "closed")

        # 2. Camera ID & Camera Name
        # Milestone alarms provide cameraId and sourceName directly on the item,
        # or source as "cameras/{guid}", or in sources list.
        camera_id = str(data.get("cameraId") or data.get("CameraId") or data.get("sourceId") or data.get("source_id") or "")
        camera_name = str(data.get("sourceName") or data.get("SourceName") or data.get("cameraName") or data.get("camera_name") or "")

        source = data.get("source") or data.get("Source")
        if isinstance(source, dict):
            if not camera_id:
                camera_id = str(source.get("id") or source.get("Id") or source.get("item", {}).get("id") or "")
            if not camera_name:
                camera_name = str(source.get("name") or source.get("Name") or source.get("item", {}).get("name") or "")
        elif isinstance(source, str) and not camera_id:
            if "/" in source:
                camera_id = source.split("/")[-1]
            else:
                camera_id = source

        sources = data.get("sources") or data.get("Sources")
        if isinstance(sources, list) and sources and not camera_id:
            first_src = sources[0]
            if isinstance(first_src, dict):
                camera_id = str(first_src.get("id") or first_src.get("Id") or "")
                if not camera_name:
                    camera_name = str(first_src.get("name") or first_src.get("Name") or "")
            elif isinstance(first_src, str):
                camera_id = first_src.split("/")[-1]

        camera_id = camera_id.replace("cameras/", "").replace("{", "").replace("}", "").strip()

        # 3. Title & Event Type
        # Milestone alarms often use name="Alarm Definition" while message contains the real event
        # (e.g. "IntrusionStart", "MotionDetected").
        name = str(data.get("name") or data.get("Name") or "").strip()
        message = str(data.get("message") or data.get("Message") or "").strip()
        legacy_type = str(data.get("legacyType") or data.get("LegacyType") or "").strip()

        if message and name.lower() in ("alarm definition", "alarm", "system alarm", ""):
            title = message
            event_type = message.lower()
        elif message and message.lower() != name.lower():
            title = message if len(message) < 60 else name
            event_type = (data.get("type") or data.get("Type") or message).lower()
        elif name and name.lower() not in ("alarm definition", "alarm", ""):
            title = name
            event_type = (data.get("type") or data.get("Type") or name).lower()
        elif legacy_type:
            title = legacy_type
            event_type = legacy_type.lower()
        else:
            title = "Security Alarm"
            event_type = "alarm"

        # 4. Severity
        # Milestone priority is usually an object: {"id": "...", "level": 1, "name": "High"} or string in severity/priority
        priority_val = data.get("priority") or data.get("Priority") or data.get("severity") or data.get("Severity")
        if isinstance(priority_val, dict):
            priority_name = str(priority_val.get("name") or "").lower()
            priority_level = priority_val.get("level")
        else:
            priority_name = str(priority_val or "").lower()
            priority_level = None

        if "crit" in priority_name or (priority_level is not None and priority_level >= 3):
            severity = "CRITICAL"
        elif "high" in priority_name or priority_level in (1, 2):
            severity = "HIGH"
        elif "med" in priority_name:
            severity = "MEDIUM"
        elif "low" in priority_name:
            severity = "LOW"
        else:
            severity = "INFO"

        # 5. Timestamp (Milestone uses "time", e.g. "2026-09-11T09:53:00.577Z")
        timestamp = (
            data.get("time")
            or data.get("Time")
            or data.get("timestamp")
            or data.get("Timestamp")
            or data.get("lastUpdatedTime")
            or ""
        )

        return {
            "id": event_id,
            "provider_event_id": event_id,
            "type": event_type,
            "event_type": event_type,
            "title": title,
            "severity": severity,
            "camera_id": camera_id,
            "provider_camera_id": camera_id,
            "camera_name": camera_name,
            "source_provider": "milestone",
            "location": data.get("location") or "",
            "timestamp": timestamp,
            "acknowledged": acknowledged,
            "payload": {
                "localId": data.get("localId"),
                "message": message,
                "raw_name": name,
                "rules": data.get("data", {}).get("rules") if isinstance(data.get("data"), dict) else None,
            },
        }
