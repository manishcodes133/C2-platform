"""
Radar Message Parser
Parses raw bytes/strings into structured dicts, then validates them.
Supports: newline-delimited JSON (primary), length-prefixed JSON (future).
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any

from app.radar.validator import ValidationError, validate


# ── Parse result ──────────────────────────────────────────────────────────────

class ParseResult:
    __slots__ = ("ok", "data", "error", "raw_line")

    def __init__(
        self,
        ok: bool,
        data: dict[str, Any] | None = None,
        error: str | None = None,
        raw_line: str = "",
    ):
        self.ok       = ok
        self.data     = data
        self.error    = error
        self.raw_line = raw_line

    def __repr__(self) -> str:
        if self.ok:
            return f"<ParseResult OK track_id={self.data.get('track_id')}>"
        return f"<ParseResult ERROR {self.error!r}>"


# ── Parser ────────────────────────────────────────────────────────────────────

def parse_line(line: str, source_addr: str = "unknown", source: str = "radar") -> ParseResult:
    """
    Parse one newline-delimited JSON line from a radar TCP stream.

    Steps:
      1. Decode JSON
      2. Validate + normalize fields
      3. Attach ingestion metadata

    Returns ParseResult with .ok=True and .data on success,
    or .ok=False and .error on failure.
    """
    line = line.strip()
    if not line:
        return ParseResult(ok=False, error="empty line", raw_line=line)

    # ── Step 1: JSON decode ───────────────────────────────────────────────────
    try:
        raw: dict[str, Any] = json.loads(line)
    except json.JSONDecodeError as exc:
        return ParseResult(
            ok=False,
            error=f"JSON decode error: {exc.msg} at pos {exc.pos}",
            raw_line=line[:200],
        )

    if not isinstance(raw, dict):
        return ParseResult(ok=False, error="payload must be a JSON object", raw_line=line[:200])

    # ── Step 2: Validate + normalize ─────────────────────────────────────────
    try:
        clean = validate(raw)
    except ValidationError as exc:
        return ParseResult(ok=False, error=str(exc), raw_line=line[:200])

    # ── Step 3: Attach metadata ───────────────────────────────────────────────
    clean["source"]      = source        # preserve caller-supplied source tag
    clean["source_addr"] = source_addr
    clean["received_at"] = datetime.now(timezone.utc).isoformat()
    clean["ingest_ns"]   = time.monotonic_ns()

    return ParseResult(ok=True, data=clean, raw_line=line)


def parse_buffer(buf: str, source_addr: str = "unknown", source: str = "radar") -> tuple[list[ParseResult], str]:
    """
    Parse all complete newline-delimited messages from a buffer.
    Returns (results, remaining_buffer).
    """
    results: list[ParseResult] = []
    while "\n" in buf:
        line, buf = buf.split("\n", 1)
        result = parse_line(line, source_addr, source=source)
        results.append(result)
    return results, buf
