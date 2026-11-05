@echo off
title C2 Machine Identity Agent (Port 8766)
echo ===================================================
echo Starting C2 Machine Identity Agent on port 8766...
echo ===================================================
"%~dp0backend\venv\Scripts\python.exe" "%~dp0backend\tools\machine_identity_agent.py" --secret-file "%~dp0.machine-binding\agent.key" --port 8766
pause

