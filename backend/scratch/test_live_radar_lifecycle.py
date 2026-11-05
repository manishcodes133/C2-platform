import json
import socket
import subprocess
import sys
import time
import urllib.request
import urllib.error

BASE_URL = "http://127.0.0.1:8000"

def get_auth_token():
    req = urllib.request.Request(
        f"{BASE_URL}/auth/login",
        data=json.dumps({"username": "admin", "password": "password"}).encode("utf-8"),
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode())
        return data.get("token") or data.get("access_token")

def request(method, path, token, data=None):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(f"{BASE_URL}{path}", data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        err_body = e.read().decode()
        try:
            return e.code, json.loads(err_body)
        except Exception:
            return e.code, {"error": err_body}

def is_port_listening(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        try:
            s.connect(("127.0.0.1", port))
            return True
        except (ConnectionRefusedError, socket.timeout, OSError):
            return False

def main():
    print("=== STARTING LIVE RADAR DYNAMIC LIFECYCLE TEST ===")
    token = get_auth_token()
    print("[1] Obtained auth token successfully.")

    # Pre-test cleanup: delete any existing test assets on 5555 or 7777
    status, existing_assets = request("GET", "/assets", token)
    if status == 200 and isinstance(existing_assets, list):
        for ea in existing_assets:
            if ea.get("tcp_port") in (5555, 7777):
                request("DELETE", f"/assets/{ea['id']}", token)
                time.sleep(0.5)

    # 1. Create a Radar asset with dynamic TCP port 5555
    print("\n[2] Creating Radar asset on TCP port 5555...")
    status, res = request("POST", "/assets", token, {
        "name": "Live Radar Dynamic 5555",
        "type": "RADAR",
        "status": "ACTIVE",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "height_m": 15.0,
        "bearing_deg": 45.0,
        "fov_deg": 90.0,
        "tcp_port": 5555
    })
    print(f"Create response status: {status}")
    assert status in (200, 201), f"Expected 200/201, got {status}: {res}"
    asset_id = res["id"]
    print(f"Created asset ID: {asset_id}, tcp_port: {res['tcp_port']}")

    time.sleep(1.0)
    # Check port 5555 is listening
    listening_5555 = is_port_listening(5555)
    print(f"Is port 5555 listening? {listening_5555}")
    assert listening_5555, "Port 5555 must be listening!"

    # 2. Test duplicate port rejection
    print("\n[3] Testing duplicate port rejection (attempting another radar on 5555)...")
    dup_status, dup_res = request("POST", "/assets", token, {
        "name": "Conflicting Radar",
        "type": "RADAR",
        "status": "ACTIVE",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "tcp_port": 5555
    })
    print(f"Duplicate port create status: {dup_status}, detail: {dup_res}")
    assert dup_status == 400, f"Expected 400 Bad Request for duplicate port, got {dup_status}"
    print("Duplicate port correctly rejected with HTTP 400!")

    # 3. Transmit packets to port 5555 using standalone developer simulator
    print("\n[4] Running standalone developer simulator targeting port 5555...")
    sim_proc = subprocess.run(
        [sys.executable, "tools/radar_simulator/simulator.py", "--port", "5555", "--targets", "4", "--rate", "5.0", "--duration", "2.0"],
        cwd=r"c:\Users\SuryaYadav\Desktop\New folder\c2-platform",
        capture_output=True,
        text=True
    )
    print(f"Simulator stdout:\n{sim_proc.stdout}")
    assert sim_proc.returncode == 0, f"Simulator exited with error: {sim_proc.stderr}"

    time.sleep(0.5)
    # Check health endpoint
    health_status, health_data = request("GET", "/health", token)
    print(f"\n[5] Health snapshot:\n{json.dumps(health_data['radar_details'], indent=2)}")
    radars = health_data["radar_details"]["radars"]
    radar_5555 = next((r for r in radars if r["tcp_port"] == 5555), None)
    assert radar_5555 is not None, "Radar 5555 must be in health radars list"
    print(f"Radar 5555 targets received: {radar_5555['targets_received']}")
    print(f"Radar 5555 total messages: {radar_5555['total_messages']}")
    assert radar_5555["targets_received"] > 0, "Radar 5555 must have received targets!"

    # 4. Update asset port from 5555 to 7777
    print("\n[6] Updating asset TCP port to 7777...")
    up_status, up_res = request("PUT", f"/assets/{asset_id}", token, {
        "name": "Live Radar Dynamic 7777",
        "type": "RADAR",
        "status": "ACTIVE",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "tcp_port": 7777
    })
    print(f"Update response status: {up_status}, new tcp_port: {up_res.get('tcp_port')}")
    assert up_status == 200, f"Expected 200, got {up_status}: {up_res}"

    time.sleep(1.0)
    listening_5555_after = is_port_listening(5555)
    listening_7777 = is_port_listening(7777)
    print(f"Is port 5555 still listening? {listening_5555_after} (Expected: False)")
    print(f"Is port 7777 now listening? {listening_7777} (Expected: True)")
    assert not listening_5555_after, "Old port 5555 must be closed"
    assert listening_7777, "New port 7777 must be listening"

    # 5. Delete asset and verify port 7777 is closed
    print("\n[7] Deleting asset...")
    del_status, del_res = request("DELETE", f"/assets/{asset_id}", token)
    print(f"Delete response status: {del_status}")
    assert del_status in (200, 204), f"Expected 200/204, got {del_status}"

    time.sleep(1.0)
    listening_7777_after = is_port_listening(7777)
    print(f"Is port 7777 still listening? {listening_7777_after} (Expected: False)")
    assert not listening_7777_after, "Port 7777 must be closed after asset deletion"

    print("\n=== ALL LIVE DYNAMIC RADAR LIFECYCLE TESTS PASSED! ===")

if __name__ == "__main__":
    main()
