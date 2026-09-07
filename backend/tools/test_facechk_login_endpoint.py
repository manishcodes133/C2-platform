import urllib.request
import json
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

url = 'https://ams.facechk.com/api/users/login'

# Test payload options
payloads = [
    {"user_name": "dynasoft.admin", "password": "password"},
    {"username": "dynasoft.admin", "password": "password"},
    {"user_name": "test", "password": "test"},
]

for p in payloads:
    body = json.dumps(p).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=body,
        headers={'Content-Type': 'application/json'},
        method='POST'
    )
    try:
        with urllib.request.urlopen(req, context=ctx) as resp:
            data = resp.read().decode('utf-8')
            print(f"Status: {resp.status}")
            print("Response:", data[:300])
            break
    except urllib.error.HTTPError as e:
        print(f"HTTPError {e.code}:", e.read().decode('utf-8')[:300])
    except Exception as e:
        print("Error:", e)
