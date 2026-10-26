"""Swagger routes protected by AccessGate, with same-origin proxy support."""
import secrets

from fastapi import Request
from fastapi.openapi.docs import get_swagger_ui_html
from starlette.responses import HTMLResponse, JSONResponse


def install_admin_docs(app):
    @app.get('/openapi.json', include_in_schema=False)
    async def schema(request: Request):
        schema = dict(app.openapi())
        # Nginx overwrites this header; never accept an arbitrary destination URL.
        prefix = '/docs-api' if request.headers.get('x-forwarded-prefix') == '/docs-api' else ''
        schema['servers'] = [{'url': prefix or '/'}]
        return JSONResponse(schema, headers={'Cache-Control': 'no-store'})

    @app.get('/docs', include_in_schema=False)
    async def docs():
        nonce = secrets.token_urlsafe(24)
        response = get_swagger_ui_html(
            openapi_url='/openapi.json', title='C2 Platform API',
            swagger_ui_parameters={'withCredentials': True, 'persistAuthorization': False},
        )
        html = response.body.decode().replace('<script>', f'<script nonce="{nonce}">')
        html = html.replace('const ui = SwaggerUIBundle({', '''const ui = SwaggerUIBundle({
        requestInterceptor: (request) => {
            const target = new URL(request.url, window.location.href);
            if (target.origin === window.location.origin) {
                request.credentials = 'same-origin';
                const cookie = document.cookie.split('; ').find(value => value.startsWith('csrf_token='));
                if (cookie && !['GET', 'HEAD', 'OPTIONS'].includes((request.method || 'GET').toUpperCase())) {
                    request.headers['X-CSRF-Token'] = decodeURIComponent(cookie.slice('csrf_token='.length));
                }
            }
            return request;
        },''')
        return HTMLResponse(html, headers={
            'Cache-Control': 'no-store',
            'Content-Security-Policy': f"default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'nonce-{nonce}'; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://fastapi.tiangolo.com; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
        })
