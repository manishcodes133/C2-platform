"""Provider-only, loopback license generator. Never deploy private keys to customers."""
import argparse
from getpass import getpass
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import secrets
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from app.licensing.codec import DOMAIN, signature_domain, b64encode, canonical, validate_payload, parse_json
from app.licensing.catalog import FEATURES, PAGE_FEATURES, validate_catalog


def sign(payload, key, key_id):
    if not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', key_id):
        raise ValueError('Key ID must contain 1–64 letters, digits, dots, underscores or hyphens.')
    validate_payload(payload)
    validate_catalog(payload)
    if payload['version'] != 2:
        raise ValueError('Only machine-specific version 2 licenses can be issued.')
    raw = canonical(payload)
    return json.dumps({'key_id': key_id, 'payload': b64encode(raw),
                      'signature': b64encode(key.sign(signature_domain(payload) + key_id.encode() + b'\x00' + raw))})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    gen = sub.add_parser('keygen')
    gen.add_argument('--private', required=True)
    gen.add_argument('--public', required=True)
    for command in ('sign', 'serve'):
        p = sub.add_parser(command)
        p.add_argument('--private', required=True)
        p.add_argument('--key-id', required=True)
        if command == 'sign':
            p.add_argument('--input', required=True)
            p.add_argument('--output', required=True)
        else:
            p.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    password = getpass('Private-key passphrase: ').encode()
    if len(password) < 12:
        parser.error('Use a passphrase of at least 12 characters.')
    if args.command == 'keygen':
        if Path(args.private).exists() or Path(args.public).exists():
            parser.error('Refusing to overwrite existing key files.')
        if getpass('Confirm passphrase: ').encode() != password:
            parser.error('Passphrases do not match.')
        key = Ed25519PrivateKey.generate()
        with open(args.private, 'xb') as output:
            output.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                         serialization.BestAvailableEncryption(password)))
        with open(args.public, 'x') as output:
            output.write(b64encode(key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)))
        print('Encrypted private key and public verification key created. Restrict private-key file permissions to the provider account.')
        return
    key = serialization.load_pem_private_key(Path(args.private).read_bytes(), password=password)
    if not isinstance(key, Ed25519PrivateKey):
        parser.error('An Ed25519 private key is required.')
    if args.command == 'sign':
        token = sign(parse_json(Path(args.input).read_bytes()), key, args.key_id)
        with open(args.output, 'x', encoding='utf-8') as output:
            output.write(token)
        print('Signed license written.')
        return
    csrf = secrets.token_urlsafe(32)
    origin = f'http://127.0.0.1:{args.port}'
    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, body, mime='application/json'):
            self.send_response(status)
            self.send_header('Content-Type', mime)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body.encode())

        def do_GET(self):
            if self.headers.get('Host') != f'127.0.0.1:{args.port}' or self.path != '/':
                return self.reply(404, '{}')
            html = (Path(__file__).with_name('license_provider.html')).read_text(encoding='utf-8')
            data = json.dumps({'features': FEATURES, 'pages': sorted(PAGE_FEATURES), 'page_features': PAGE_FEATURES, 'csrf': csrf, 'id': str(uuid.uuid4())})
            self.reply(200, html.replace('/*CONFIG*/', f'const config = {data};'), 'text/html; charset=utf-8')

        def do_POST(self):
            if self.path != '/sign' or self.headers.get('Host') != f'127.0.0.1:{args.port}' or self.headers.get('Origin') != origin or self.headers.get('X-Provider-CSRF') != csrf:
                return self.reply(403, '{}')
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 65536:
                    raise ValueError('Request size is invalid')
                token = sign(parse_json(self.rfile.read(size)), key, args.key_id)
                self.reply(200, json.dumps({'token': token}))
            except ValueError as exc:
                self.reply(400, json.dumps({'detail': str(exc)}))
        def log_message(self, *args):
            pass
    print(f'Provider generator ready: {origin} — trusted provider workstation only; Ctrl+C to stop.')
    HTTPServer(('127.0.0.1', args.port), Handler).serve_forever()


if __name__ == '__main__':
    main()
