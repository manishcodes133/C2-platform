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
    
    # Search for "Public API Details" component / service
    matches = re.findall(r'.{0,150}Public API Details.{0,300}', js)
    print(f"Total 'Public API Details' matches: {len(matches)}")
    for m in matches[:10]:
        print("--- MATCH ---")
        print(m.strip())

    # Search for openApi endpoints in JS
    open_api = re.findall(r'.{0,100}openApi.{0,200}', js)
    print(f"\nTotal 'openApi' matches: {len(open_api)}")
    for oa in open_api[:10]:
        print("--- OPENAPI ---")
        print(oa.strip())
