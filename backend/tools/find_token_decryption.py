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
    
    # Search for login handling / ams_token / decrypt
    matches = re.findall(r'.{0,150}ams_token.{0,150}', js)
    print("ams_token matches:")
    for m in matches[:10]:
        print("  ", m.strip())

    # Search for login method body
    login_body = re.findall(r'.{0,100}login\(.{0,300}', js)
    print("\nLogin method matches:")
    for lb in login_body[:5]:
        print("  ", lb.strip())
