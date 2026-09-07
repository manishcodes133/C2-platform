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
    
    # Search for api/public/list or public/list
    matches = re.findall(r'.{0,150}api/public/list.{0,250}', js)
    for m in matches[:5]:
        print("--- MATCH API/PUBLIC/LIST ---")
        print(m.strip())

    # Search for how the token is shown on Public API Details
    token_ui = re.findall(r'.{0,100}Authorization: bearer.{0,200}', js, re.IGNORECASE)
    for tu in token_ui[:5]:
        print("--- TOKEN UI ---")
        print(tu.strip())
