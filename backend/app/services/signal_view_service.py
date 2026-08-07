import os
import sys
import subprocess
import logging
import psutil
from app.config import settings

logger = logging.getLogger(__name__)

# ======================================================
# TEMPORARILY DISABLED - SIGNAL VIEW FEATURE
# Reason: Signal View is being disabled for testing.
# ======================================================
# def check_and_launch_decodio() -> dict:
#     exe_path = settings.DECODIO_EXECUTABLE_PATH
# 
#     # 1. Check if decodio.exe is already running
#     running = False
#     for proc in psutil.process_iter(['name', 'exe']):
#         try:
#             if proc.info['name'] and proc.info['name'].lower() == "decodio.exe":
#                 running = True
#                 break
#             if proc.info['exe'] and os.path.basename(proc.info['exe']).lower() == "decodio.exe":
#                 running = True
#                 break
#         except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
#             continue
# 
#     if running:
#         logger.info("Decodio process checked: already running.")
#         return {"success": True, "status": "already_running"}
# 
#     # 2. Check if file exists
#     if not exe_path or not os.path.exists(exe_path):
#         msg = f"Decodio executable not found at: {exe_path}"
#         logger.error(msg)
#         return {
#             "success": False,
#             "status": "failed",
#             "message": msg
#         }
# 
#     # 3. Launch process
#     try:
#         creation_flags = 0
#         if sys.platform == "win32":
#             # DETACHED_PROCESS (0x08) | CREATE_NEW_PROCESS_GROUP (0x200)
#             creation_flags = 0x00000008 | 0x00000200
# 
#         cwd = os.path.dirname(exe_path)
#         logger.info("Launching Decodio.exe in background from path=%s CWD=%s", exe_path, cwd)
#         subprocess.Popen([exe_path], creationflags=creation_flags, cwd=cwd)
#         return {"success": True, "status": "launched"}
#     except Exception as e:
#         msg = f"Failed to launch Decodio: {str(e)}"
#         logger.exception(msg)
#         return {
#             "success": False,
#             "status": "failed",
#             "message": msg
#         }
# ======================================================
# END TEMPORARY DISABLE
# ======================================================
