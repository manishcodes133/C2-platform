# Standalone Radar TCP Simulator (Developer / Testing Tool)

This standalone simulator is an independent developer and QA testing tool for the C2 Platform.
It is **never** automatically started by the C2 FastAPI server.

## Purpose
Simulates moving radar targets with kinematic behavior (heading drift, speed variation, Cartesian coordinates relative to radar origin) and transmits newline-delimited JSON frames over a TCP socket directly into a configured C2 Radar Asset listener (`0.0.0.0:<port>`).

## Prerequisites
1. Ensure the C2 backend is running.
2. In the C2 UI (or via API `POST /assets`), create a Radar Asset with `type: RADAR` and assign a TCP Port (e.g., `5555`).
3. Verify that C2 has bound the listener on port `5555`.

## Usage

```bash
# Basic run with defaults (port 5555, 5 targets, 5.0 Hz update rate)
python tools/radar_simulator/simulator.py --port 5555

# Custom configuration
python tools/radar_simulator/simulator.py --host 127.0.0.1 --port 5555 --targets 8 --rate 10.0 --duration 60.0

# Quiet mode (suppress per-packet stdout)
python tools/radar_simulator/simulator.py --port 5555 --targets 12 --rate 5.0 --quiet
```

## CLI Parameters
- `--host`: Target C2 listener IP/host (default: `127.0.0.1`).
- `--port`: Target TCP port where C2 is listening for that radar asset (required).
- `--targets`: Number of simulated radar targets (default: `5`).
- `--rate`: Frame update rate in Hz / messages per second (default: `5.0`).
- `--duration`: Duration in seconds to run (default: run until `Ctrl+C`).
- `--quiet`: Suppress per-packet logging.
