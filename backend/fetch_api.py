import urllib.request
import json

try:
    req = urllib.request.Request("http://127.0.0.1:8000/api/pids/map-config")
    with urllib.request.urlopen(req) as response:
        data = json.loads(response.read().decode('utf-8'))
        with open("C:/Users/ASUS/OneDrive/Documents/c2-platform/backend/trace.json", "w") as f:
            json.dump(data, f, indent=2)
except Exception as e:
    with open("C:/Users/ASUS/OneDrive/Documents/c2-platform/backend/trace.json", "w") as f:
        json.dump({"error": str(e)}, f, indent=2)
