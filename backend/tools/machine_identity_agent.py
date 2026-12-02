"""Local machine identity helper; run on the Docker host, never in an image.

Uses only Python's standard library. No hardware serial is sent to C2.
"""
import argparse
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import platform
import re
import subprocess
from urllib.parse import urlsplit, parse_qs
from uuid import UUID


def hardware_identity():
    if platform.system() == 'Windows':
        result = subprocess.run(
            ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
             # Import CimCmdlets explicitly: a stray file named Get-CimInstance in a PATH directory
             # (e.g. System32) otherwise shadows the cmdlet and the query returns nothing.
             'Import-Module CimCmdlets -ErrorAction Stop; '
             '(Get-CimInstance -ClassName Win32_ComputerSystemProduct -ErrorAction Stop).UUID'],
            check=True, capture_output=True, text=True, timeout=20,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        raw = result.stdout.strip()
    elif platform.system() == 'Linux':
        raw = Path('/sys/class/dmi/id/product_uuid').read_text().strip()
    else:
        raise RuntimeError('Supported hosts are Windows and Linux with a hardware UUID.')
    value = UUID(raw)
    if value.int in (0, (1 << 128) - 1):
        raise ValueError('Host has no usable hardware UUID.')
    return 'sha256:' + hashlib.sha256(b'C2-MACHINE-ID-V1\x00' + str(value).encode('ascii')).hexdigest()


def make_server(secret, machine_id, port):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass  # Do not log bearer tokens, challenges or hardware identifiers.

        def do_GET(self):
            target = urlsplit(self.path)
            params = parse_qs(target.query)
            nonce = params.get('nonce', [''])[0]
            authorized = hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + secret.hex())
            if (self.headers.get('Origin') is not None or not authorized or target.path != '/identity'
                    or set(params) != {'nonce'} or len(params['nonce']) != 1
                    or not re.fullmatch(r'[0-9a-f]{64}', nonce)):
                self.send_error(403, 'Identity request denied')
                return
            signature = hmac.new(secret, (nonce + ':' + machine_id).encode('ascii'), hashlib.sha256).hexdigest()
            data = json.dumps({'machine_id': machine_id, 'nonce': nonce, 'signature': signature}).encode('ascii')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(data)
    # Loopback only: no LAN listener or browser CORS access.
    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--secret-file', type=Path)
    parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--show-id', action='store_true')
    args = parser.parse_args()
    machine_id = hardware_identity()
    if args.show_id:
        print(machine_id)
        return
    if not args.secret_file:
        parser.error('--secret-file is required')
    secret = args.secret_file.read_bytes()
    if len(secret) != 32:
        parser.error('Agent secret must contain exactly 32 random bytes')
    make_server(secret, machine_id, args.port).serve_forever()


if __name__ == '__main__':
    main()
