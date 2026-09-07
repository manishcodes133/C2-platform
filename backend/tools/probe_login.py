import urllib.request
import json
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

base = 'https://ams.facechk.com'
endpoints = [
    '/api/public/login',
    '/api/login',
    '/api/auth/login',
    '/login',
    '/api/v1/login',
    '/api/user/login',
    '/api/admin/login',
    '/api/public/user/login',
    '/api/public/admin/login',
    '/api/public/auth/login',
    '/api/mobile/login',
    '/api/app/login',
    '/api/public/employee/login',
    '/api/public/office/login',
]

payloads = [
    {'username': 'test', 'password': 'test'},
    {'user_name': 'test', 'password': 'test'},
    {'email': 'test', 'password': 'test'},
    {'user_id': 'test', 'password': 'test'}
]

for ep in endpoints:
    url = base + ep
    for p in payloads:
        req = urllib.request.Request(
            url,
            data=json.dumps(p).encode('utf-8'),
            headers={'Content-Type': 'text/plain'},
            method='POST'
        )
        try:
            with urllib.request.urlopen(req, context=ctx, timeout=3) as resp:
                print(f"SUCCESS {ep}: {resp.status} - {resp.read().decode('utf-8', errors='ignore')[:150]}")
                break
        except urllib.error.HTTPError as e:
            err_body = e.read().decode('utf-8', errors='ignore')
            if e.code != 404:
                print(f"FOUND ENDPOINT {ep} (HTTP {e.code}): {err_body[:150]}")
                break
        except Exception as e:
            pass
