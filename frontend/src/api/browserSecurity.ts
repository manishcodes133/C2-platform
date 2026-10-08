/** Attach browser credentials only to the configured C2 API authority. */
export function installBrowserSecurity() {
  const original = window.fetch.bind(window);
  const configured = (import.meta as any).env?.VITE_API_BASE_URL || `${window.location.protocol}//${window.location.hostname}:8000`;
  const apiOrigin = new URL(configured, window.location.origin).origin;
  window.fetch = (input, init) => {
    const request = new Request(input, init);
    if (![apiOrigin, window.location.origin].includes(new URL(request.url).origin)) return original(request);
    const headers = new Headers(request.headers);
    const csrf = document.cookie.split('; ').find(v => v.startsWith('csrf_token='))?.split('=')[1];
    if (csrf && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) headers.set('X-CSRF-Token', decodeURIComponent(csrf));
    return original(new Request(request, {headers, credentials: 'include'}));
  };
}
