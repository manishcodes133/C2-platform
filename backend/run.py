"""
run.py — Production-safe uvicorn launcher for Windows.

Fixes: ValueError: too many file descriptors in select()

Root cause:
  Python's default asyncio event loop on Windows uses select() which has a
  hard limit of 512–1024 file descriptors. With 4 radar TCP connections, DB
  pool, Redis, WebSockets, and signal analyzer TCP, this limit is easily
  exceeded.

Fix:
  Switch to WindowsProactorEventLoopPolicy (IOCP-based, no FD limit) BEFORE
  uvicorn starts. This must happen in the __main__ process, not inside the app.

Usage:
  python run.py                    # default: port 8000, 1 worker
  python run.py --port 8000        # explicit port
  python run.py --reload           # dev mode with auto-reload
"""
import sys
import os

# ── CRITICAL: Set ProactorEventLoop BEFORE importing uvicorn ─────────────────
# This must be the very first asyncio operation on Windows.
# ProactorEventLoop uses Windows IOCP (I/O Completion Ports) — no FD limit.
if sys.platform == "win32":
    import asyncio
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
    print("[STARTUP] Windows ProactorEventLoop policy set (IOCP, no FD limit)")

import uvicorn

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="C2 Platform Backend")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host")
    parser.add_argument("--port", type=int, default=8000, help="Bind port")
    parser.add_argument("--reload", action="store_true", help="Enable auto-reload (dev)")
    parser.add_argument("--workers", type=int, default=1, help="Number of workers")
    args = parser.parse_args()

    # On Windows with ProactorEventLoop, use loop="asyncio" (not "uvloop")
    # workers > 1 requires --no-reload and is not recommended on Windows
    uvicorn.run(
        "app.main:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        workers=args.workers if not args.reload else 1,
        loop="asyncio",          # use asyncio (ProactorEventLoop already set above)
        log_level="info",
        access_log=True,
        # Increase timeouts for long-lived WebSocket connections
        timeout_keep_alive=120,
        ws_ping_interval=30,
        ws_ping_timeout=60,
    )
