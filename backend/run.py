"""
Server launcher with WindowsSelectorEventLoopPolicy configured.
Required on Windows to support add_reader()/add_writer() for TCP listeners and sockets.
"""
import sys
import asyncio

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import uvicorn

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, loop="asyncio", reload=False)
