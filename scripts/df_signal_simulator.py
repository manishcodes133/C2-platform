#!/usr/bin/env python3
"""
Direction Finder TCP Signal Simulator
======================================
Simulates a Direction Finder device streaming RF signal detection telemetry.

Architecture:
- Coordinates (latitude/longitude) are NOT hardcoded here.
- The C2 platform dynamically resolves the Asset coordinates from the database
  using the configured `system_id` / `network_node_id` relationship.
- If the Admin updates Asset coordinates in the Admin UI, future signals
  automatically reflect the new coordinates on the tactical map without restarting this script.
"""

import argparse
import json
import random
import socket
import sys
import time
from datetime import datetime, timezone

# Default Configuration
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 5014
DEFAULT_SYSTEM_ID = "1001"
DEFAULT_INTERVAL_SECONDS = 1.0


def generate_signal(system_id: str) -> dict:
    """
    Generate a single Direction Finder signal packet.
    Notice: No 'lat' or 'lon' fields are present. Coordinates are resolved
    server-side from the Asset database configuration.
    """
    return {
        "system_id": str(system_id),
        "id": random.randint(880000, 889999),
        "status": random.choice(["UPDATE", "HOLD", "OBSOLETE"]),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "freq": round(random.uniform(400, 500), 3),
        "bw": round(random.uniform(5, 300), 2),
        "power": round(random.uniform(-95, -65), 1),
        "snr": round(random.uniform(15, 35), 1),
        "doa": 310,
    }


def run_client(host: str, port: int, system_id: str, interval: float, count: int | None = None) -> None:
    print("=" * 65)
    print(" Direction Finder TCP Signal Simulator (No Hardcoded Coordinates)")
    print("=" * 65)
    print(f" Target Host : {host}")
    print(f" Target Port : {port}")
    print(f" System ID   : {system_id}")
    print(f" Interval    : {interval}s")
    print(f" Coordinates : Dynamically resolved server-side by C2 platform")
    print("=" * 65)

    sent_count = 0

    while True:
        try:
            print(f"[*] Connecting to TCP receiver at {host}:{port}...")
            with socket.create_connection((host, port), timeout=5) as sock:
                print(f"[+] Connected to {host}:{port}. Streaming signals...")

                while True:
                    packet = generate_signal(system_id=system_id)
                    line = json.dumps(packet) + "\n"
                    sock.sendall(line.encode("utf-8"))

                    sent_count += 1
                    print(
                        f"[{datetime.now().strftime('%H:%M:%S')}] #{sent_count} "
                        f"Sent: id={packet['id']} freq={packet['freq']}MHz "
                        f"doa={packet['doa']}° status={packet['status']} (system_id={system_id})"
                    )

                    if count is not None and sent_count >= count:
                        print(f"[*] Reached target count of {count} packets. Exiting.")
                        return

                    time.sleep(interval)

        except (ConnectionRefusedError, socket.timeout, BrokenPipeError, ConnectionResetError, OSError) as exc:
            print(f"[-] Connection issue: {exc}. Retrying in 2.0s...")
            time.sleep(2.0)
        except KeyboardInterrupt:
            print("\n[*] Simulator stopped by operator.")
            sys.exit(0)


def main():
    parser = argparse.ArgumentParser(
        description="Stream simulated Direction Finder telemetry to the C2 TCP receiver without hardcoded coordinates."
    )
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"TCP host (default: {DEFAULT_HOST})")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"TCP port (default: {DEFAULT_PORT})")
    parser.add_argument("--system-id", default=DEFAULT_SYSTEM_ID, help=f"System ID / Node ID (default: {DEFAULT_SYSTEM_ID})")
    parser.add_argument("--interval", type=float, default=DEFAULT_INTERVAL_SECONDS, help="Seconds between packets")
    parser.add_argument("--count", type=int, default=None, help="Stop after N packets (default: run indefinitely)")

    args = parser.parse_args()
    run_client(
        host=args.host,
        port=args.port,
        system_id=args.system_id,
        interval=args.interval,
        count=args.count,
    )


if __name__ == "__main__":
    main()
