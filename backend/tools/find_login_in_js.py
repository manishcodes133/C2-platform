import urllib.request
import re
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

url = 'https://ams.facechk.com/main.1b76d82362e39ce1.js'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
with urllib.request.urlopen(req, context=ctx) as r:
    js = r.read().decode('utf-8', errors='ignore')
    print("Downloaded main JS. Length:", len(js))
    
    # Search for login related strings
    matches = re.findall(r'.{0,50}login.{0,50}', js, re.IGNORECASE)
    print(f"Total 'login' matches: {len(matches)}")
    for m in matches[:15]:
        print("  MATCH:", m.strip())
        
    # Search for http/https endpoints
    endpoints = set(re.findall(r'https?://[^\s"\'\`]+', js))
    print("\nEndpoints found:")
    for ep in list(endpoints)[:20]:
        print("  EP:", ep)

    # Search for POST request paths
    paths = set(re.findall(r'["\'](/[^"\']+)["\']', js))
    print("\nAPI-like paths:")
    api_paths = [p for p in paths if 'api' in p or 'login' in p or 'auth' in p]
    for p in api_paths[:30]:
        print("  PATH:", p)
