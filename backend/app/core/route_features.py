"""Route -> permission resource mapping used by AccessGate (RBAC).

Each endpoint resolves to one resource ("feature"); AccessGate then requires
``<feature>:read`` or ``<feature>:write``. Unknown endpoints resolve to None and
are denied, so new modules fail closed until they are mapped here.
"""
from starlette.routing import Match

# Page -> resources it uses. Kept as the source of the assignable resource list.
PAGE_FEATURES = {
    '/admin/database': ['system'],
    '/admin': ['assets'],
    '/admin/users': ['users', 'roles', 'permissions'], '/admin/assets': ['assets', 'vehicle', 'direction_finder'],
    '/admin/geospatial': ['geospatial'], '/admin/geofences': ['tactical', 'geospatial'],
    '/admin/audit-logs': ['audit'], '/admin/rules': ['rule_engine'],
    '/admin/rule-builder': ['rule_engine'],
    '/admin/alert-management': ['alerts'], '/admin/alerts': ['alerts', 'sop'],
    '/admin/reporting': ['reports'], '/admin/reporting/create': ['reports'],
    '/vms': ['vms', 'assets'], '/vms/bookmarks': ['vms'],
    '/operator/intelli-search': ['intelli_search'],
    '/vms/dashboard': ['vms', 'assets'], '/vms/playback': ['vms'], '/vms/diagnostics': ['vms'],
    '/pids': ['pids', 'assets'], '/operator': ['dashboard'],
    '/operator/command-center': ['dashboard', 'assets', 'alerts', 'tracking'],
    '/operator/dashboard': ['dashboard', 'assets', 'alerts', 'rf'],
    '/operator/sms': ['sms'],
    '/operator/map': ['tactical', 'assets', 'geospatial', 'tracking', 'alerts'],
    '/operator/electric-fence': ['electric_fence', 'assets'],
    '/operator/floodlight': ['flood_light', 'assets'], '/floodlight': ['flood_light'],
    '/operator/access-control': ['access_control'], '/operator/alerts': ['alerts', 'sop'],
    '/operator/tcp-client': ['tcp_listener'], '/operator/tcpclient': ['tcp_listener'],
    '/operator/signal-analyzer': ['signal_analyzer', 'receiver_location', 'rf', 'signal'],
    '/reports': ['reports'], '/planning': ['tactical'],
    '/jammer/control': ['jammer', 'hpm'], '/cellular/interception': ['crfs', 'telecom', 'cdr'],
    '/telecom/intelligence': ['telecom', 'cdr', 'crfs'],
    '/operator/df-intelligence': ['direction_finder', 'rf', 'receiver_location'],
    '/operator/decodio/device-selector': ['decodio'], '/operator/vehicle-tracking': ['vehicle', 'assets'],
    '/operator/radar': ['radar', 'anti_drone', 'tracking', 'assets', 'mode'],
    '/operator/jammer': ['jammer', 'hpm'], '/operator/reporting': ['reports'],
    '/operator/reporting/create': ['reports'], '/operator/reporting/preview': ['reports'],
    '/operator/reporting/success': ['reports'],
}
FEATURES = sorted({f for features in PAGE_FEATURES.values() for f in features} | {'audit', 'system', 'simulator'})


def feature_for_endpoint(endpoint, path):
    module = getattr(endpoint, '__module__', '')
    for name in ('vms', 'pids', 'flood_light', 'access_control'):
        if f'.modules.{name}.' in module:
            return name
    if module == 'app.features.intelli_search.router':
        return 'intelli_search'
    if module == 'app.audit.router':
        return 'audit'
    if module == 'app.modules.rule_engine.api.router':
        return 'rule_engine'
    if module == 'app.modules.map_popup.api.router':
        return 'vms' if path.startswith('/api/cameras/') else 'alerts'
    name = module.rsplit('.', 1)[-1]
    aliases = {'df_intelligence_router': 'direction_finder', 'websocket_router': {'/ws/alerts': 'alerts', '/ws/assets': 'assets',
               '/ws/rf': 'rf', '/ws/rf-data': 'rf', '/ws/vehicles': 'vehicle'}.get(path),
               'ws_gateway': ('radar' if path.startswith('/ws/radar/') else
                              'rf' if path == '/ws/rf/signals' else 'system' if path == '/ws/system' else None),
               'signal_stream_router': 'signal_analyzer',
               'radar_api': 'radar', 'radar_debug_router': 'radar',
               'apu_router': 'jammer',
               'dual_axis_apu_router': 'jammer',
               'alert_management_router': 'alerts',
               'signal_analyzer_auth': 'signal_analyzer'}
    if name == 'auth_configuration_router':
        return 'users'
    if name == 'database_configuration_router':
        return 'system'
    if name in aliases:
        return aliases[name]
    for prefix in ('electric_fence', 'jammer', 'signal_analyzer', 'receiver_location'):
        if name.startswith(prefix):
            return prefix
    name = name.removesuffix('_router')
    if name in FEATURES:
        return name
    if module == 'app.main':
        if path.startswith('/api/access-logs/') or 'facechk' in path or path == '/api/debug/check-image-in-response':
            return 'access_control'
        return {'/ws/alerts': 'alerts', '/ws/assets': 'assets', '/ws/rf': 'rf',
                '/ws/vehicles': 'vehicle', '/ws/jammer/live': 'jammer'}.get(path, 'system')
    return None


def route_feature(owner, scope):
    """Resolve the endpoint the router will actually use, then map it to a resource.

    Includes Starlette's trailing-slash redirect. Never grants from URL prefixes.
    """
    partial = False
    for route in owner.routes:
        match, child = route.matches(scope)
        if match == Match.FULL:
            return feature_for_endpoint(child.get('endpoint', getattr(route, 'endpoint', None)),
                                        scope['path'].rstrip('/') or '/')
        partial = partial or match == Match.PARTIAL
    # A method mismatch takes precedence over slash redirects in Starlette.
    if partial or scope['type'] != 'http' or not owner.router.redirect_slashes or scope['path'] == '/':
        return None
    redirect_scope = dict(scope)
    redirect_scope['path'] = (scope['path'].rstrip('/') if scope['path'].endswith('/')
                              else scope['path'] + '/')
    for route in owner.routes:
        match, child = route.matches(redirect_scope)
        # Several methods may be registered separately on the same path; the
        # redirected request selects FULL even after an earlier PARTIAL match.
        if match == Match.FULL:
            return feature_for_endpoint(child.get('endpoint', getattr(route, 'endpoint', None)),
                                        redirect_scope['path'].rstrip('/') or '/')
    return None
