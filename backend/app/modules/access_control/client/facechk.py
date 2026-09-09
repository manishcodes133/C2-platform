"""
FaceChk AMS REST client
=======================
Thin async wrapper over the documented public endpoints at
``https://ams.facechk.com/api/public``.

Key integration facts verified against FaceChk AMS:
1. **Public API Authentication**: Uses a dedicated, fixed Public API Bearer token
   (configured in ``FACECHK_PUBLIC_API_TOKEN``).
2. **Every endpoint is POST**, including read-only list endpoints.
3. **``content-type: text/plain``** is what the vendor documents, even though
   the body is JSON.
4. **"Optional" body fields must be present**: ``office_name`` and ``device_usage``
   must be sent as empty strings ``""`` rather than omitted.
5. **Success can be HTTP 201 or 200**: Transport status 201 Created or 200 OK
   with envelope ``{"status": true, "status_code": 200, "data": [...]}``.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
from datetime import date
from typing import Any, AsyncIterator

import httpx

from ..config import settings

logger = logging.getLogger(__name__)


def decode_jwt_claims(token: str) -> dict[str, Any]:
    """Safely decode JWT claims without logging or exposing secrets."""
    try:
        part = token.split(".")[1]
        part += "=" * (-len(part) % 4)
        return json.loads(base64.urlsafe_b64decode(part))
    except Exception:
        return {}


class FaceChkError(RuntimeError):
    """Raised when FaceChk returns a non-success envelope or is unreachable."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        endpoint: str | None = None,
        payload: Any = None,
        request_body: Any = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.endpoint = endpoint
        self.payload = payload
        self.request_body = request_body


class FaceChkNotConfigured(FaceChkError):
    """Raised when FACECHK_PUBLIC_API_TOKEN is not present in the environment."""


class FaceChkForbidden(FaceChkError):
    """The token is valid but the account lacks public API authorization."""


class FaceChkClient:
    """Async client for the FaceChk AMS public API.

    Use as a context manager so the underlying connection pool is closed::

        async with FaceChkClient() as fc:
            rows = await fc.detailed_attendance(start, end)
    """

    # ── Endpoint paths (vendor-documented) ───────────────────────────────────
    EP_DETAILED = "/api/public/detailed"
    EP_MARK_SYNCED = "/api/public/detailed/mark/synced"
    EP_SIMPLIFIED = "/api/public/simplified"
    EP_EMPLOYEE_ADD = "/api/public/employee/add"
    EP_EMPLOYEE_EDIT = "/api/public/employee/edit"
    EP_EMPLOYEE_DELETE = "/api/public/employee/delete"
    EP_EMPLOYEE_LIST = "/api/public/employee/list"
    EP_EMPLOYEE_ALLOT = "/api/public/employee/allot"
    EP_SHIFT_ROSTER_UPDATE = "/api/public/shift-roster/update"
    EP_INTRUDER = "/api/public/intruder"

    def __init__(
        self,
        *,
        base_url: str | None = None,
        token: str | None = None,
        timeout: float | None = None,
        max_retries: int | None = None,
    ) -> None:
        self._base_url = (base_url or settings.facechk_base_url).rstrip("/")
        raw_token = token if token is not None else settings.effective_public_api_token
        self._token = raw_token.strip() if raw_token else ""
        self._timeout = timeout if timeout is not None else settings.facechk_timeout_seconds
        self._max_retries = (
            max_retries if max_retries is not None else settings.facechk_max_retries
        )
        self._client: httpx.AsyncClient | None = None

    # ── Lifecycle ────────────────────────────────────────────────────────────
    async def __aenter__(self) -> "FaceChkClient":
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            timeout=httpx.Timeout(self._timeout),
        )
        return self

    async def __aexit__(self, *exc_info: Any) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _headers(self) -> dict[str, str]:
        import re
        clean_token = re.sub(r"^bearer\s+", "", self._token, flags=re.IGNORECASE).strip()
        if not clean_token:
            raise FaceChkNotConfigured(
                "FACECHK_PUBLIC_API_TOKEN is not configured in backend/.env."
            )
        return {
            # Vendor documents a lowercase "bearer" prefix.
            "Authorization": f"bearer {clean_token}",
            "content-type": settings.facechk_content_type,
        }

    # ── Core request ─────────────────────────────────────────────────────────
    async def _post(
        self,
        endpoint: str,
        body: dict[str, Any],
    ) -> dict[str, Any]:
        """POST a JSON body as text/plain and unwrap the FaceChk envelope."""
        if self._client is None:
            raise FaceChkError(
                "FaceChkClient used outside its context manager", endpoint=endpoint
            )

        headers = self._headers()
        content = json.dumps(body, default=str)

        last_error: Exception | None = None
        for attempt in range(1, self._max_retries + 1):
            try:
                response = await self._client.post(endpoint, content=content, headers=headers)
            except httpx.HTTPError as exc:
                last_error = exc
                logger.warning(
                    "access_control.facechk.transport_error endpoint=%s attempt=%d/%d err=%s",
                    endpoint, attempt, self._max_retries, exc,
                )
                if attempt < self._max_retries:
                    await asyncio.sleep(min(2 ** attempt, 10))
                    continue
                raise FaceChkError(
                    f"FaceChk unreachable: {exc}", endpoint=endpoint
                ) from exc

            # 5xx and 429 are worth retrying; 4xx is not.
            if response.status_code >= 500 or response.status_code == 429:
                last_error = FaceChkError(
                    f"FaceChk returned HTTP {response.status_code}",
                    status_code=response.status_code,
                    endpoint=endpoint,
                )
                logger.warning(
                    "access_control.facechk.http_%d endpoint=%s attempt=%d/%d",
                    response.status_code, endpoint, attempt, self._max_retries,
                )
                if attempt < self._max_retries:
                    await asyncio.sleep(min(2 ** attempt, 10))
                    continue
                raise last_error

            if response.status_code >= 400:
                raise FaceChkError(
                    f"FaceChk returned HTTP {response.status_code}: {response.text[:400]}",
                    status_code=response.status_code,
                    endpoint=endpoint,
                )

            try:
                payload = response.json()
            except ValueError as exc:
                raise FaceChkError(
                    f"FaceChk returned non-JSON body: {response.text[:400]}",
                    status_code=response.status_code,
                    endpoint=endpoint,
                ) from exc

            if isinstance(payload, dict):
                self._raise_for_envelope(payload, endpoint, body)
                return payload
            return {"data": payload}

        raise FaceChkError(
            f"FaceChk request failed after {self._max_retries} attempts: {last_error}",
            endpoint=endpoint,
        )

    @staticmethod
    def _raise_for_envelope(
        payload: dict[str, Any], endpoint: str, request_body: Any = None
    ) -> None:
        """Reject an error envelope that arrived with a 2xx HTTP status."""
        body_status = payload.get("status_code")
        msg = payload.get("message") or ""

        # 403 / "verified": false — token rejected or account not permitted.
        if payload.get("verified") is False or body_status == 403:
            raise FaceChkForbidden(
                msg or "FaceChk Public API denied this request (User Not Authorized)",
                status_code=body_status or 403,
                endpoint=endpoint,
                payload=payload,
                request_body=request_body,
            )

        # Documented failure envelope.
        if payload.get("status") is False:
            raise FaceChkError(
                msg or "FaceChk reported failure",
                status_code=body_status,
                endpoint=endpoint,
                payload=payload,
                request_body=request_body,
            )

        # Any other error code carried in the body.
        if isinstance(body_status, int) and body_status >= 400:
            raise FaceChkError(
                msg or f"FaceChk returned {body_status}",
                status_code=body_status,
                endpoint=endpoint,
                payload=payload,
                request_body=request_body,
            )

        # A success envelope always carries "status": true. Anything without it
        # and without a "data" key is unrecognised.
        if "status" not in payload and "data" not in payload:
            raise FaceChkError(
                msg or f"Unrecognised FaceChk envelope: {payload}",
                status_code=body_status,
                endpoint=endpoint,
                payload=payload,
                request_body=request_body,
            )

    # ── 1. Detailed Attendance (every punch) ─────────────────────────────────
    async def detailed_attendance(
        self,
        start_date: date | str,
        end_date: date | str,
        *,
        page: int = 1,
        office_name: str | None = None,
        device_usage: str | None = None,
    ) -> dict[str, Any]:
        """One page of punches. Returns the full envelope (needs ``total_pages``)."""
        usage = (
            device_usage if device_usage is not None else settings.facechk_device_usage
        )
        office = office_name if office_name is not None else settings.facechk_office_name
        return await self._post(
            self.EP_DETAILED,
            {
                "start_date": str(start_date),
                "office_name": office or "",
                "end_date": str(end_date),
                "device_usage": usage or "",
                "page": page,
                # page_size + include_image asks FaceChk to embed each punch's
                # device-captured photo as base64 in the row (field
                # "image_base64"), instead of a bare attendance record.
                "page_size": 100,
                "include_image": True,
            },
        )

    async def iter_detailed_attendance(
        self,
        start_date: date | str,
        end_date: date | str,
        *,
        office_name: str | None = None,
        device_usage: str | None = None,
        max_pages: int | None = None,
    ) -> AsyncIterator[list[dict[str, Any]]]:
        """Yield each page's ``data`` list, stopping at ``total_pages``."""
        limit = max_pages if max_pages is not None else settings.sync_max_pages
        page = 1
        total_pages = 1
        while page <= total_pages and page <= limit:
            envelope = await self.detailed_attendance(
                start_date,
                end_date,
                page=page,
                office_name=office_name,
                device_usage=device_usage,
            )
            total_pages = int(envelope.get("total_pages") or 1)
            rows = envelope.get("data") or []
            if not rows:
                return
            yield rows
            page += 1

    # ── 1b. Intruder log (unregistered / unrecognised faces) ─────────────────
    async def intruder_events(
        self,
        start_date: date | str,
        end_date: date | str,
        *,
        page: int = 1,
        office_name: str | None = None,
        device_usage: str | None = None,
    ) -> dict[str, Any]:
        """One page of intruder (unregistered-face) detections."""
        usage = (
            device_usage if device_usage is not None else settings.facechk_device_usage
        )
        office = office_name if office_name is not None else settings.facechk_office_name
        return await self._post(
            self.EP_INTRUDER,
            {
                "start_date": str(start_date),
                "end_date": str(end_date),
                "office_name": office or "",
                "device_usage": usage or "",
                "page": page,
                "page_size": 100,
                "include_image": True,
            },
        )

    async def iter_intruder_events(
        self,
        start_date: date | str,
        end_date: date | str,
        *,
        office_name: str | None = None,
        device_usage: str | None = None,
        max_pages: int | None = None,
    ) -> AsyncIterator[list[dict[str, Any]]]:
        """Yield each page's ``data`` list, stopping at ``total_pages``."""
        limit = max_pages if max_pages is not None else settings.sync_max_pages
        page = 1
        total_pages = 1
        while page <= total_pages and page <= limit:
            envelope = await self.intruder_events(
                start_date,
                end_date,
                page=page,
                office_name=office_name,
                device_usage=device_usage,
            )
            total_pages = int(envelope.get("total_pages") or 1)
            rows = envelope.get("data") or []
            if not rows:
                return
            yield rows
            page += 1

    # ── 2. Mark rows synced ──────────────────────────────────────────────────
    async def mark_synced(self, ids: list[int]) -> dict[str, Any]:
        """Acknowledge ingested punch rows so FaceChk stops re-serving them."""
        if not ids:
            return {"status": True, "message": "nothing to mark"}
        return await self._post(self.EP_MARK_SYNCED, {"ids": ids})

    # ── 3. Simplified Attendance (first IN / last OUT per day) ───────────────
    async def simplified_attendance(
        self,
        start_date: date | str,
        end_date: date | str,
        *,
        page: int = 1,
        office_name: str | None = None,
    ) -> dict[str, Any]:
        office = office_name if office_name is not None else settings.facechk_office_name
        return await self._post(
            self.EP_SIMPLIFIED,
            {
                "office_name": office or "",
                "start_date": str(start_date),
                "end_date": str(end_date),
                "page": page,
            },
        )

    # ── 4/5/6. Employee write operations ─────────────────────────────────────
    async def add_employee(self, employee: dict[str, Any]) -> dict[str, Any]:
        return await self._post(self.EP_EMPLOYEE_ADD, employee)

    async def add_employees(self, employees: list[dict[str, Any]]) -> dict[str, Any]:
        return await self._post(self.EP_EMPLOYEE_ADD, {"employees": employees})

    async def edit_employee(self, employee: dict[str, Any]) -> dict[str, Any]:
        return await self._post(self.EP_EMPLOYEE_EDIT, employee)

    async def delete_employee(self, employee_code: str) -> dict[str, Any]:
        return await self._post(self.EP_EMPLOYEE_DELETE, {"employee_id": employee_code})

    async def delete_employees(self, employee_codes: list[str]) -> dict[str, Any]:
        return await self._post(
            self.EP_EMPLOYEE_DELETE, {"employee_ids": employee_codes}
        )

    # ── 7. Employee list ─────────────────────────────────────────────────────
    async def list_employees(self, *, page: int = 1) -> dict[str, Any]:
        return await self._post(self.EP_EMPLOYEE_LIST, {"page": page})

    async def iter_employees(
        self, *, max_pages: int | None = None
    ) -> AsyncIterator[list[dict[str, Any]]]:
        limit = max_pages if max_pages is not None else settings.employee_sync_max_pages
        page = 1
        total_pages = 1
        while page <= total_pages and page <= limit:
            envelope = await self.list_employees(page=page)
            total_pages = int(envelope.get("total_pages") or 1)
            rows = envelope.get("data") or []
            if not rows:
                return
            yield rows
            page += 1

    # ── 8. Allot employee to devices ─────────────────────────────────────────
    async def allot_employee(
        self, employee_code: str, allotments: list[dict[str, str]]
    ) -> dict[str, Any]:
        """``allotments`` items are ``{"device_name": ..., "office_name": ...}``."""
        return await self._post(
            self.EP_EMPLOYEE_ALLOT,
            {"employee_id": employee_code, "allotments": allotments},
        )

    # ── 9. Shift roster ──────────────────────────────────────────────────────
    async def update_shift_roster(
        self, employees: list[dict[str, Any]]
    ) -> dict[str, Any]:
        return await self._post(self.EP_SHIFT_ROSTER_UPDATE, {"employees": employees})

    # ── Health probe ─────────────────────────────────────────────────────────
    async def ping(self) -> bool:
        """Cheap reachability check used by the module health endpoint."""
        try:
            await self.list_employees(page=1)
            return True
        except FaceChkError:
            return False

    async def probe(self) -> dict[str, Any]:
        """Diagnostic: report exactly why the API is or is not usable."""
        try:
            await self.list_employees(page=1)
            return {"ok": True, "detail": "authorised"}
        except FaceChkForbidden as exc:
            return {"ok": False, "reason": "forbidden", "detail": str(exc)}
        except FaceChkNotConfigured as exc:
            return {"ok": False, "reason": "no_token", "detail": str(exc)}
        except FaceChkError as exc:
            return {"ok": False, "reason": "error", "detail": str(exc)}
