import urllib.request
import re
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

req = urllib.request.Request('https://ams.facechk.com/login', headers={'User-Agent': 'Mozilla/5.0'})
try:
    with urllib.request.urlopen(req, context=ctx) as resp:
        html = resp.read().decode('utf-8', errors='ignore')
        print("HTML length:", len(html))
        scripts = re.findall(r'src=["\'](.*?)["\']', html)
        print("Scripts:", scripts)

        # Download main js bundle if any
        for s in scripts:
            if 'main' in s or 'app' in s or 'bundle' in s or s.endswith('.js'):
                js_url = s if s.startswith('http') else 'https://ams.facechk.com/' + s.lstrip('/')
                print("Fetching JS:", js_url)
                try:
                    req_js = urllib.request.Request(js_url, headers={'User-Agent': 'Mozilla/5.0'})
                    with urllib.request.urlopen(req_js, context=ctx) as r_js:
                        js_text = r_js.read().decode('utf-8', errors='ignore')
                        print("JS length:", len(js_text))
                        # Search for api paths in JS
                        apis = set(re.findall(r'["\'](/api/[^"\']+)["\']', js_text))
                        print("Found APIs in JS:", list(apis)[:20])
                except Exception as ex:
                    print("Error fetching JS:", ex)
except Exception as e:
    print("Error:", e)
