import urllib.request
import json
import base64
import re
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

# 1. Decode PDF example token
pdf_tok = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX25hbWUiOiJlaW5ldDIuYWRtaW4iLCJ0eXBlX29mX3VzZXIiOiJBRE1JTiIsImlhdCI6MTc4NDE4MDk1NywiZXhwIjoxODE1NzE2OTU3fQ.N8ezksIguIzzsUsYEZ7EmkP8P8mu9ilT209Rj66uVfI'
p1 = pdf_tok.split('.')[1]
p1 += '=' * (-len(p1) % 4)
pdf_claims = json.loads(base64.urlsafe_b64decode(p1))
print('=== PDF Sample Token Claims (Public API) ===')
print(json.dumps(pdf_claims, indent=2))

# 2. Decode the token from dynasoft.admin login
login_tok = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX25hbWUiOiJkeW5hc29mdC5hZG1pbiIsInR5cGVfb2ZfdXNlciI6Ik9GRklDRV9BRE1JTiIsImlhdCI6MTc4NzcyMjU5MSwiZXhwIjoxODE5MjU4NTkxfQ.-6Vw7UkLlJILD3uf5KW_p3P8dj3ltcwRAIcPQ128czo'
p2 = login_tok.split('.')[1]
p2 += '=' * (-len(p2) % 4)
login_claims = json.loads(base64.urlsafe_b64decode(p2))
print('\n=== Login Token Claims (dynasoft.admin) ===')
print(json.dumps(login_claims, indent=2))

# 3. Search main JS for Public API routes & token generation in FaceChk portal
url = 'https://ams.facechk.com/main.1b76d82362e39ce1.js'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
with urllib.request.urlopen(req, context=ctx) as r:
    js = r.read().decode('utf-8', errors='ignore')
    print('\n=== Searching Angular JS Bundle for Public API Features ===')
    # Search for apiDocument or publicApi
    doc_matches = re.findall(r'.{0,100}apiDocument.{0,100}', js)
    for m in doc_matches[:5]:
        print('  DOC:', m.strip())

    # Search for permissions / roles in JS
    perm_matches = re.findall(r'.{0,100}public.{0,100}', js, re.IGNORECASE)
    print(f'Total public occurrences: {len(perm_matches)}')
    for pm in [p.strip() for p in perm_matches if 'api' in p.lower() or 'token' in p.lower() or 'role' in p.lower()][:15]:
        print('  PERM:', pm)
