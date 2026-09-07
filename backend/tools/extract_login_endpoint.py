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
    
    # Search for baseUrl
    matches = re.findall(r'.{0,100}baseUrl.{0,100}', js)
    print("BaseUrl matches:")
    for m in matches[:10]:
        print("  ", m.strip())

    # Search for login property definition
    login_matches = re.findall(r'.{0,50}login:\s*["\'][^"\']+["\'].{0,50}', js)
    print("\nLogin property matches:")
    for lm in login_matches:
        print("  ", lm.strip())
