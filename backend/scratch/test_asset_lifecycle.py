import requests
import json

BASE_URL = "http://127.0.0.1:8000"

# Obtain JWT token via /auth/login
login_res = requests.post(f"{BASE_URL}/auth/login", json={"username": "admin", "password": "password"})
if login_res.status_code != 200:
    print("Login failed:", login_res.status_code, login_res.text)
    raise SystemExit(1)

token = login_res.json().get("token")
headers = {"Authorization": f"Bearer {token}"}
print("Authenticated successfully as admin.")

print("--- 1. Testing Invalid Port (< 1024) ---")
res = requests.post(f"{BASE_URL}/assets", headers=headers, json={
    "name": "Test Radar Bad Port",
    "type": "RADAR",
    "status": "ACTIVE",
    "latitude": 28.6139,
    "longitude": 77.2090,
    "tcp_port": 80
})
print("Status:", res.status_code)
print("Response:", res.json())
assert res.status_code == 422

print("\n--- 2. Testing Missing Port ---")
res = requests.post(f"{BASE_URL}/assets", headers=headers, json={
    "name": "Test Radar Missing Port",
    "type": "RADAR",
    "status": "ACTIVE",
    "latitude": 28.6139,
    "longitude": 77.2090,
})
print("Status:", res.status_code)
print("Response:", res.json())
assert res.status_code == 422

print("\n--- 3. Testing Valid Radar Asset Creation on Port 9101 ---")
# Check if Radar Alpha already exists or create it
res = requests.get(f"{BASE_URL}/assets?type=RADAR", headers=headers)
existing = res.json()
print("Existing Radars:", len(existing))
for r in existing:
    print(f" - {r.get('name')} (id={r.get('id')}, port={r.get('tcp_port')}, status={r.get('status')})")

# Create or reuse Radar Alpha
radar_alpha_id = None
for r in existing:
    if r.get("tcp_port") == 9101 and r.get("status") == "ACTIVE":
        radar_alpha_id = r.get("id")
        break

if not radar_alpha_id:
    res = requests.post(f"{BASE_URL}/assets", headers=headers, json={
        "name": "Radar Alpha",
        "type": "RADAR",
        "status": "ACTIVE",
        "latitude": 28.6139,
        "longitude": 77.2090,
        "circle_range_km": 50,
        "height_m": 10.0,
        "bearing_deg": 0.0,
        "fov_deg": 120.0,
        "tcp_port": 9101
    })
    print("Created Radar Alpha:", res.status_code, res.json())
    assert res.status_code in (200, 201)
    radar_alpha_id = res.json().get("id")
else:
    print("Radar Alpha with port 9101 already exists:", radar_alpha_id)

print("\n--- 4. Testing Duplicate Active Port Rejection (Port 9101) ---")
res = requests.post(f"{BASE_URL}/assets", headers=headers, json={
    "name": "Duplicate Radar Alpha",
    "type": "RADAR",
    "status": "ACTIVE",
    "latitude": 28.6139,
    "longitude": 77.2090,
    "tcp_port": 9101
})
print("Duplicate Status:", res.status_code)
print("Duplicate Response:", res.json())
assert res.status_code == 400
assert "9101 is already assigned" in res.json().get("detail", "")

print("\n--- 5. Checking Radar Health Endpoint ---")
res = requests.get(f"{BASE_URL}/anti-drone/radar-health", headers=headers)
print("Health Status:", res.status_code)
health_data = res.json()
print("Health Overview:", json.dumps({
    "radar_tcp": health_data.get("radar_tcp"),
    "connection": health_data.get("connection"),
    "messages_per_sec": health_data.get("messages_per_sec"),
    "targets": health_data.get("targets"),
    "radars_count": len(health_data.get("radars", {})),
}, indent=2))

print("\nALL VERIFICATIONS PASSED!")
