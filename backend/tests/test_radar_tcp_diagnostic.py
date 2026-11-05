"""
Local Radar TCP Diagnostic Test Client.

Connects to 127.0.0.1:9101, remains connected for 10 seconds,
counts received messages, parses JSON, counts targets, and prints average messages/sec.
"""
import json
import socket
import time
import sys

HOST = "127.0.0.1"
PORT = 9101
DURATION_SEC = 10.0

def run_diagnostic():
    print(f"[DIAGNOSTIC] Connecting to {HOST}:{PORT}...")
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(5.0)
    try:
        s.connect((HOST, PORT))
    except Exception as exc:
        print(f"[DIAGNOSTIC] Connection failed: {exc}")
        return 1

    print(f"Connected to {HOST}:{PORT}")
    start_time = time.monotonic()
    buf = b""
    messages_received = 0
    targets_parsed = 0
    invalid_messages = 0

    try:
        while time.monotonic() - start_time < DURATION_SEC:
            try:
                chunk = s.recv(4096)
            except socket.timeout:
                continue
            if not chunk:
                print("[DIAGNOSTIC] Connection closed by server (EOF)")
                break

            buf += chunk
            while b"\n" in buf:
                line_bytes, buf = buf.split(b"\n", 1)
                line = line_bytes.decode("utf-8", errors="replace").strip()
                if not line:
                    continue

                messages_received += 1
                try:
                    data = json.loads(line)
                    targets = data.get("targets", [])
                    targets_parsed += len(targets)
                except Exception as exc:
                    invalid_messages += 1
    finally:
        s.close()

    elapsed = time.monotonic() - start_time
    avg_rate = messages_received / max(elapsed, 0.001)

    print("-" * 50)
    print(f"Diagnostic Duration: {elapsed:.2f}s")
    print(f"Messages received: {messages_received} in {int(elapsed)} seconds")
    print(f"Targets parsed: {targets_parsed}")
    print(f"Invalid messages: {invalid_messages}")
    print(f"Average rate: {avg_rate:.2f} messages/sec")
    print("-" * 50)

    if messages_received >= 40 and targets_parsed >= 480:
        print("[DIAGNOSTIC] SUCCESS: Radar simulator stream is healthy and meeting criteria.")
        return 0
    else:
        print("[DIAGNOSTIC] WARNING: Did not receive expected volume of messages/targets.")
        return 2

if __name__ == "__main__":
    sys.exit(run_diagnostic())
