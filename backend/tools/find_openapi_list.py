import urllib.request
import json
import re
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

url = 'https://ams.facechk.com/main.1b76d82362e39ce1.js'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
with urllib.request.urlopen(req, context=ctx) as r:
    js = r.read().decode('utf-8', errors='ignore')
    
    # Search for api/public/list usages
    matches = re.findall(r'.{0,100}openApi\.list.{0,100}', js)
    for m in matches[:5]:
        print("--- MATCH openApi.list ---")
        print(m.strip())

    # Search for token generation or retrieval in API Management
    api_mgmt = re.findall(r'.{0,100}ApiManagement.{0,100}', js)
    for am in api_mgmt[:5]:
        print("--- API MGMT ---")
        print(am.strip())
