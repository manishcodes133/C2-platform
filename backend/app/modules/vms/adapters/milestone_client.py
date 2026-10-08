"""
MilestoneClient — HTTP client for Milestone XProtect REST API.
==============================================================
Responsibilities:
    - OAuth2 token acquisition and refresh (client-credentials /
      Resource Owner Password Credentials — ROPC — via
      /API/IDP/connect/token).
    - Thread/async-safe token cache with proactive refresh before
      expiry.
    - A single, reusable httpx.AsyncClient per instance.
    - Building endpoint URLs from host + api_version only —
      NO stored URLs; every path is generated on-demand.
    - Generic GET / POST / PATCH / DELETE helpers used by
      MilestoneProvider.
    - Automatic re-authentication on 401 (one retry).

Authentication flow (Milestone XProtect REST API):
    POST  {host}/API/IDP/connect/token
    Content-Type: application/x-www-form-urlencoded
    Body:
        grant_type=password
        client_id=GrantValidatorClient          ← configurable
        username={username}
        password={password}

    Response (200 OK):
        {
          "access_token":  "...",
          "token_type":    "Bearer",
          "expires_in":    3600,
          "refresh_token": "..."             ← may be absent
        }

Browser isolation:
    The browser never receives Milestone tokens. This client is
    exclusively backend-side. WebRTC signalling endpoints return
    only sessionId, offerSDP and iceServers to the browser.
"""

from __future__ import annotations

import asyncio
import logging
import ssl
import time
from typing import Any, Optional
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)


# ─── Exceptions ───────────────────────────────────────────────────────────────


class MilestoneClientError(Exception):
    """Base exception for all Milestone client errors."""


class MilestoneConnectionError(MilestoneClientError):
    """Transport-level failure (TCP, TLS, timeout)."""


class MilestoneAuthError(MilestoneClientError):
    """Authentication / authorisation failure."""


class MilestoneAPIError(MilestoneClientError):
    """The Milestone API returned an HTTP 4xx or 5xx."""

    def __init__(self, message: str, status_code: int = 0, body: Any = None):
        super().__init__(message)
        self.status_code = status_code
        self.body = body


# ─── Token store ──────────────────────────────────────────────────────────────


class MilestoneTokenStore:
    """
    In-process token cache for a single Milestone server.

    Thread-safe via asyncio.Lock; safe for use inside a single event-loop
    (the standard FastAPI deployment model).

    The store proactively refreshes the token when fewer than
    ``_EXPIRY_BUFFER_SECONDS`` seconds remain on the current token so that
    in-flight requests are not disrupted.
    """

    _EXPIRY_BUFFER_SECONDS: int = 60  # refresh 60 s before actual expiry

    def __init__(self) -> None:
        self._access_token: Optional[str] = None
        self._refresh_token: Optional[str] = None
        self._expires_at: float = 0.0  # monotonic clock
        self._lock: asyncio.Lock = asyncio.Lock()

    # ── Public interface ──────────────────────────────────────────────────────

    def is_valid(self) -> bool:
        """Return True if the cached token has not expired (with buffer)."""
        return (
            self._access_token is not None
            and time.monotonic() < self._expires_at - self._EXPIRY_BUFFER_SECONDS
        )

    def store(
        self,
        access_token: str,
        expires_in: int,
        refresh_token: Optional[str] = None,
    ) -> None:
        """Persist a newly obtained token set."""
        self._access_token = access_token
        self._refresh_token = refresh_token
        self._expires_at = time.monotonic() + expires_in
        logger.debug(
            "[MilestoneToken] Stored: expires_in=%ds has_refresh=%s",
            expires_in,
            refresh_token is not None,
        )

    def get_access_token(self) -> Optional[str]:
        """Return the cached access token or None if expired / absent."""
        if self.is_valid():
            return self._access_token
        return None

    def get_refresh_token(self) -> Optional[str]:
        return self._refresh_token

    def invalidate(self) -> None:
        """Force re-authentication on the next request."""
        self._access_token = None
        self._refresh_token = None
        self._expires_at = 0.0
        logger.debug("[MilestoneToken] Invalidated")


# ─── Client ───────────────────────────────────────────────────────────────────


class MilestoneClient:
    """
    Async HTTP client for the Milestone XProtect REST API.

    Instantiated once per :class:`MilestoneProvider` and reused across
    all requests.  The provider is responsible for calling :meth:`close`
    when the provider is shut down.

    Parameters
    ----------
    base_url:
        Full origin of the Milestone API Gateway, e.g.
        ``https://milestone-host:443``.
    username:
        Milestone user account (Windows or Basic authentication user).
    password:
        Plaintext password (decrypted from the database before being
        passed here; never stored on disk).
    api_version:
        The XProtect REST API version string, e.g. ``"v1"`` or ``"v2"``.
        Used when building endpoint paths:
        ``/API/{api_version}/cameras``.
    client_id:
        OAuth2 client registration to use.  Defaults to
        ``"GrantValidatorClient"`` which works on all standard XProtect
        deployments.  Configurable so customers with custom IDP
        registrations can override it without a code change.
    verify_ssl:
        Whether to verify the server's TLS certificate.
    timeout:
        Per-request timeout in seconds.
    """

    # Milestone IDP token endpoint (always at this path regardless of version)
    _TOKEN_PATH = "/API/IDP/connect/token"

    def __init__(
        self,
        base_url: str,
        username: str,
        password: str,
        api_version: str = "v1",
        client_id: str = "GrantValidatorClient",
        verify_ssl: bool = True,
        timeout: int = 30,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._username = username
        self._password = password
        self._api_version = api_version
        self._client_id = client_id
        self._verify_ssl = verify_ssl
        self._timeout = timeout

        self._token_store = MilestoneTokenStore()
        self._http: Optional[httpx.AsyncClient] = None
        self._auth_lock: asyncio.Lock = asyncio.Lock()

        logger.info(
            "[MilestoneClient] Initialised: base_url=%s api_version=%s client_id=%s",
            self._base_url,
            self._api_version,
            self._client_id,
        )

    # ── Endpoint URL generation ───────────────────────────────────────────────

    def url(self, path: str) -> str:
        """
        Build a full URL.

        ``path`` may be either:
        - A raw path string starting with ``/`` (used as-is).
        - A logical name resolved by :meth:`endpoint`:
          ``"token"``, ``"cameras"``, ``"alarms"``, etc.
        """
        if path.startswith("/"):
            return f"{self._base_url}{path}"
        return f"{self._base_url}{self.endpoint(path)}"

    def endpoint(self, name: str) -> str:
        """
        Return the canonical Milestone REST path for a logical resource name.

        Only ``api_version`` is substituted; host / port come from
        :attr:`_base_url`.  This is the single location where endpoint
        paths are defined — no other file may hard-code Milestone URLs.

        Supported names
        ---------------
        token            → /API/IDP/connect/token
        cameras          → /API/{v}/cameras
        camera           → /API/{v}/cameras/{id}  (pass id as extra kwarg)
        camera_status    → /API/{v}/cameras/{id}/status
        alarms           → /API/{v}/alarms
        hardware         → /API/{v}/hardware
        recording_servers→ /API/{v}/recordingServers
        webrtc_session   → /API/{v}/webRTC/session
        webrtc_ice       → /API/{v}/webRTC/iceCandidates
        ptz_move         → /API/{v}/ptz/cameras/{id}/relative
        ptz_abs          → /API/{v}/ptz/cameras/{id}/absolute
        ptz_stop         → /API/{v}/ptz/cameras/{id}/stop
        ptz_presets      → /API/{v}/ptz/cameras/{id}/presets
        ptz_home         → /API/{v}/ptz/cameras/{id}/home
        recordings       → /API/{v}/cameras/{id}/sequences
        """
        v = self._api_version
        clean_v = v[5:] if v.startswith("rest/") else v
        _PATHS = {
            "token":            "/API/IDP/connect/token",
            "cameras":          f"/API/{v}/cameras",
            "alarms":           f"/API/{v}/alarms",
            "hardware":         f"/API/{v}/hardware",
            "recording_servers":f"/API/{v}/recordingServers",
            "webrtc_session":   f"/API/{v}/webRTC/session",
            "webrtc_ice":       f"/API/{v}/webRTC/iceCandidates",
            "bookmarks":        f"/api/rest/{clean_v}/bookmarks",
        }
        return _PATHS.get(name, f"/API/{v}/{name}")

    def camera_endpoint(self, name: str, camera_id: str) -> str:
        """Build a camera-scoped endpoint path."""
        v = self._api_version
        _CAMERA_PATHS = {
            "camera":        f"/API/{v}/cameras/{quote(camera_id, safe='')}",
            "camera_status": f"/API/{v}/cameras/{quote(camera_id, safe='')}/status",
            "recordings":    f"/API/{v}/cameras/{quote(camera_id, safe='')}/sequences",
            "ptz_move":      f"/API/{v}/ptz/cameras/{quote(camera_id, safe='')}/relative",
            "ptz_abs":       f"/API/{v}/ptz/cameras/{quote(camera_id, safe='')}/absolute",
            "ptz_stop":      f"/API/{v}/ptz/cameras/{quote(camera_id, safe='')}/stop",
            "ptz_presets":   f"/API/{v}/ptz/cameras/{quote(camera_id, safe='')}/presets",
            "ptz_home":      f"/API/{v}/ptz/cameras/{quote(camera_id, safe='')}/home",
        }
        return _CAMERA_PATHS.get(name, f"/API/{v}/cameras/{quote(camera_id, safe='')}/{name}")

    # ── HTTP client lifecycle ─────────────────────────────────────────────────

    async def _get_http(self) -> httpx.AsyncClient:
        """Return (or lazily create) the shared httpx client."""
        if self._http is None or self._http.is_closed:
            ssl_ctx: Any = True
            if not self._verify_ssl:
                ssl_ctx = ssl.create_default_context()
                ssl_ctx.check_hostname = False
                ssl_ctx.verify_mode = ssl.CERT_NONE

            self._http = httpx.AsyncClient(
                base_url=self._base_url,
                timeout=httpx.Timeout(self._timeout),
                verify=ssl_ctx,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                follow_redirects=True,
            )
            logger.debug("[MilestoneClient] httpx client created: %s", self._base_url)
        return self._http

    async def close(self) -> None:
        """Close the shared httpx client and invalidate the token store."""
        if self._http and not self._http.is_closed:
            await self._http.aclose()
            self._http = None
        self._token_store.invalidate()
        logger.info("[MilestoneClient] Closed")

    # ── Authentication ────────────────────────────────────────────────────────

    async def authenticate(self) -> str:
        """
        Ensure a valid access token is in the store and return it.

        Uses an asyncio Lock so that concurrent requests trigger only one
        token fetch rather than a thundering herd against the IDP.
        """
        # Fast path — no lock needed if the token is still valid.
        token = self._token_store.get_access_token()
        if token:
            return token

        async with self._auth_lock:
            # Re-check after acquiring the lock (another coroutine may have
            # already refreshed while we were waiting).
            token = self._token_store.get_access_token()
            if token:
                return token

            # Try refresh_token flow first (if available)
            refresh = self._token_store.get_refresh_token()
            if refresh:
                try:
                    return await self._refresh(refresh)
                except MilestoneAuthError:
                    logger.warning(
                        "[MilestoneToken] Refresh failed — falling back to password grant"
                    )
                    self._token_store.invalidate()

            # Full password grant
            return await self._password_grant()

    async def _password_grant(self) -> str:
        """Obtain a new token using the ROPC grant."""
        http = await self._get_http()
        token_url = self._base_url + self._TOKEN_PATH

        payload = {
            "grant_type": "password",
            "client_id": self._client_id,
            "username": self._username,
            "password": self._password,
        }

        logger.debug("[MilestoneToken] Password grant → %s", token_url)

        try:
            resp = await http.post(
                token_url,
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        except httpx.ConnectError as exc:
            raise MilestoneConnectionError(
                f"Cannot connect to Milestone IDP at {token_url}: {exc}"
            ) from exc
        except httpx.TimeoutException as exc:
            raise MilestoneConnectionError(
                f"Timeout while authenticating with Milestone: {exc}"
            ) from exc

        if resp.status_code == 401 or resp.status_code == 400:
            raise MilestoneAuthError(
                f"Milestone authentication failed (HTTP {resp.status_code}): "
                f"{resp.text[:300]}"
            )
        if resp.status_code >= 400:
            raise MilestoneAPIError(
                f"Milestone IDP error (HTTP {resp.status_code})",
                status_code=resp.status_code,
                body=resp.text[:500],
            )

        data = resp.json()
        access_token: str = data["access_token"]
        expires_in: int = int(data.get("expires_in", 3600))
        refresh_token: Optional[str] = data.get("refresh_token")

        self._token_store.store(access_token, expires_in, refresh_token)
        logger.info(
            "[MilestoneToken] Authenticated: expires_in=%ds", expires_in
        )
        return access_token

    async def _refresh(self, refresh_token: str) -> str:
        """Obtain a new access token using the refresh_token grant."""
        http = await self._get_http()
        token_url = self._base_url + self._TOKEN_PATH

        payload = {
            "grant_type": "refresh_token",
            "client_id": self._client_id,
            "refresh_token": refresh_token,
        }

        logger.debug("[MilestoneToken] Refresh grant → %s", token_url)

        try:
            resp = await http.post(
                token_url,
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            raise MilestoneConnectionError(str(exc)) from exc

        if resp.status_code in (400, 401):
            raise MilestoneAuthError("Milestone refresh token rejected")

        data = resp.json()
        access_token: str = data["access_token"]
        expires_in: int = int(data.get("expires_in", 3600))
        new_refresh: Optional[str] = data.get("refresh_token", refresh_token)

        self._token_store.store(access_token, expires_in, new_refresh)
        logger.info("[MilestoneToken] Refreshed: expires_in=%ds", expires_in)
        return access_token

    # ── Authenticated request helpers ─────────────────────────────────────────

    async def _authorised_request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[dict] = None,
        json: Optional[Any] = None,
        data: Optional[Any] = None,
        extra_headers: Optional[dict] = None,
        retry_on_401: bool = True,
    ) -> httpx.Response:
        """
        Execute an HTTP request with a Bearer token.

        Automatically re-authenticates once on 401.
        """
        token = await self.authenticate()
        http = await self._get_http()

        headers: dict = {"Authorization": f"Bearer {token}"}
        if extra_headers:
            headers.update(extra_headers)

        # Build the full URL if path is a relative path
        full_url = self.url(path) if path.startswith("/") else self.url(self.endpoint(path))

        logger.debug("[MilestoneClient] %s %s", method, full_url)

        try:
            resp = await http.request(
                method=method,
                url=full_url,
                params=params,
                json=json,
                data=data,
                headers=headers,
            )
        except httpx.ConnectError as exc:
            raise MilestoneConnectionError(
                f"Cannot connect to Milestone at {full_url}: {exc}"
            ) from exc
        except httpx.TimeoutException as exc:
            raise MilestoneConnectionError(
                f"Milestone request timeout: {exc}"
            ) from exc

        if resp.status_code == 401 and retry_on_401:
            logger.warning("[MilestoneClient] 401 — re-authenticating and retrying")
            self._token_store.invalidate()
            return await self._authorised_request(
                method, path,
                params=params, json=json, data=data,
                extra_headers=extra_headers,
                retry_on_401=False,
            )

        return resp

    def _raise_for_status(self, resp: httpx.Response) -> None:
        """Raise a typed exception for 4xx / 5xx responses."""
        if resp.status_code == 401:
            raise MilestoneAuthError(
                f"Milestone authorisation failed (HTTP 401): {resp.text[:300]}"
            )
        if resp.status_code == 403:
            raise MilestoneAuthError(
                f"Milestone access forbidden (HTTP 403): {resp.text[:300]}"
            )
        if resp.status_code >= 400:
            raise MilestoneAPIError(
                f"Milestone API error (HTTP {resp.status_code}): {resp.text[:300]}",
                status_code=resp.status_code,
                body=resp.text[:1000],
            )

    def _parse_response(self, resp: httpx.Response) -> Any:
        """Parse an HTTP response as JSON, or return the raw text."""
        self._raise_for_status(resp)
        if not resp.content:
            return None
        try:
            return resp.json()
        except Exception:
            return resp.text

    # ── Public HTTP verbs ─────────────────────────────────────────────────────

    async def get(
        self,
        path: str,
        params: Optional[dict] = None,
    ) -> Any:
        """Authenticated GET request."""
        resp = await self._authorised_request("GET", path, params=params)
        return self._parse_response(resp)

    async def post(
        self,
        path: str,
        json: Optional[Any] = None,
        params: Optional[dict] = None,
        extra_headers: Optional[dict] = None,
    ) -> Any:
        """Authenticated POST request."""
        resp = await self._authorised_request(
            "POST", path, json=json, params=params, extra_headers=extra_headers
        )
        return self._parse_response(resp)

    async def patch(
        self,
        path: str,
        json: Optional[Any] = None,
        params: Optional[dict] = None,
    ) -> Any:
        """Authenticated PATCH request."""
        resp = await self._authorised_request("PATCH", path, json=json, params=params)
        return self._parse_response(resp)

    async def delete(
        self,
        path: str,
        params: Optional[dict] = None,
    ) -> Any:
        """Authenticated DELETE request."""
        resp = await self._authorised_request("DELETE", path, params=params)
        return self._parse_response(resp)

    async def post_raw_sdp(
        self,
        path: str,
        sdp: str,
        params: Optional[dict] = None,
    ) -> httpx.Response:
        """
        POST an SDP body with Content-Type: application/sdp.

        Returns the raw httpx.Response so the caller can inspect the
        status code and headers directly (needed for WebRTC signalling
        where a 201 is expected, not a 200).
        """
        token = await self.authenticate()
        http = await self._get_http()
        full_url = self.url(path) if path.startswith("/") else self.url(self.endpoint(path))

        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/sdp",
            "Accept": "application/sdp",
        }

        logger.debug("[MilestoneClient] POST SDP → %s", full_url)

        try:
            resp = await http.post(
                full_url,
                content=sdp.encode("utf-8"),
                headers=headers,
                params=params,
            )
        except httpx.ConnectError as exc:
            raise MilestoneConnectionError(str(exc)) from exc
        except httpx.TimeoutException as exc:
            raise MilestoneConnectionError(str(exc)) from exc

        if resp.status_code == 401:
            self._token_store.invalidate()
            token = await self.authenticate()
            headers["Authorization"] = f"Bearer {token}"
            try:
                resp = await http.post(
                    full_url,
                    content=sdp.encode("utf-8"),
                    headers=headers,
                    params=params,
                )
            except (httpx.ConnectError, httpx.TimeoutException) as exc:
                raise MilestoneConnectionError(str(exc)) from exc

        return resp

    # ── Server information ────────────────────────────────────────────────────

    async def get_server_info(self) -> dict:
        """
        Probe Milestone for version metadata.

        Attempts GET /API/{v}/serverInfo or similar; falls back to a
        minimal response if the endpoint does not exist on this version.
        """
        v = self._api_version
        try:
            data = await self.get(f"/API/{v}/serverInfo")
            if isinstance(data, dict):
                return {
                    "product_name": data.get("ProductDisplayName", "Milestone XProtect"),
                    "server_version": data.get("ProductVersion"),
                    "api_version": v,
                }
        except MilestoneAPIError as exc:
            if exc.status_code == 404:
                logger.debug("[MilestoneClient] /serverInfo not found (older API version)")
            else:
                logger.warning("[MilestoneClient] get_server_info failed: %s", exc)
        except MilestoneClientError as exc:
            logger.warning("[MilestoneClient] get_server_info failed: %s", exc)

        return {
            "product_name": "Milestone XProtect",
            "server_version": None,
            "api_version": v,
        }

    async def health_check(self) -> bool:
        """
        Return True if the Milestone API Gateway is reachable and
        the credentials are valid.
        """
        try:
            await self.authenticate()
            return True
        except MilestoneClientError as exc:
            logger.warning("[MilestoneClient] Health check failed: %s", exc)
            return False
