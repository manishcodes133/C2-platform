"""Explicit page/API entitlement relationship; new modules fail closed."""
# Shared APIs can serve multiple pages. A grant permits the API only when at least
# one of its consuming pages is granted; browser-supplied route headers are ignored.
PAGE_FEATURES = {
    '/admin/database': ['system'],
    '/admin': ['assets'],
    '/admin/users': ['users', 'roles', 'permissions'], '/admin/assets': ['assets', 'vehicle', 'direction_finder'],
    '/admin/geospatial': ['geospatial'], '/admin/geofences': ['tactical', 'geospatial'],
    '/admin/audit-logs': ['audit'], '/admin/rules': ['rule_engine'],
    '/admin/rule-builder': ['rule_engine'],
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
    '/jammer/control': ['jammer'], '/cellular/interception': ['crfs', 'telecom', 'cdr'],
    '/telecom/intelligence': ['telecom', 'cdr', 'crfs'],
    '/operator/df-intelligence': ['direction_finder', 'rf', 'receiver_location'],
    '/operator/decodio/device-selector': ['decodio'], '/operator/vehicle-tracking': ['vehicle', 'assets'],
    '/operator/radar': ['radar', 'anti_drone', 'tracking', 'assets', 'mode'],
    '/operator/jammer': ['jammer'], '/operator/reporting': ['reports'],
    '/operator/reporting/create': ['reports'], '/operator/reporting/preview': ['reports'],
    '/operator/reporting/success': ['reports'],
    '/screen/radar': ['radar'], '/screen/map': ['tactical', 'assets'],
    '/screen/events': ['alerts'], '/screen/threat': ['anti_drone'],
    '/operator/anti-drone': ['anti_drone'], '/operator/tactical-radar': ['radar'],
    '/operator/tracking': ['tracking'], '/operator/fusion': ['tracking'],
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


def permitted(payload, feature):
    # development licenses with customer_id='development' get everything
    if payload.get('customer_id') == 'development':
        return True
    if feature in ('audit', 'rule_engine', 'simulator', 'system'):
        return True
    return feature in payload['features'] and any(
        feature in PAGE_FEATURES.get(page, []) for page in payload['pages'])


def validate_catalog(payload):
    from .codec import fail
    # Accept historical signed grants for removed pages without re-enabling them.
    retired_pages = {'/operator/interception', '/operator/simulation-testing', '/operator/simulation', '/crfs/live', '/admin/command-center', '/admin/overview', '/admin/alerts', '/admin/reporting', '/admin/reporting/create'}
    if set(payload['features']) - set(FEATURES) or set(payload['pages']) - set(PAGE_FEATURES) - retired_pages:
        fail('LICENSE_ENTITLEMENTS_UNKNOWN', 'License contains unsupported features or pages.')


SHARED_SOCKET_PATHS = {'/ws/alerts', '/ws/rf-data', '/ws/rf', '/ws/assets', '/ws/vehicles'}


def shared_message_allowed(payload, message):
    """Legacy broadcast sockets carry several modules; never trust their URL alone."""
    if not isinstance(message, dict):
        return False
    kind = str(message.get('type') or message.get('event') or '').lower()
    if kind in {'ping', 'pong', 'connected'}:
        return True
    for prefix, feature in [('vms', 'vms'), ('crfs', 'crfs'), ('decodio', 'decodio'),
                            ('incident', 'vms'), ('df', 'direction_finder'), ('triangulation', 'direction_finder'),
                            ('asset', 'assets'), ('vehicle', 'vehicle'), ('radar', 'radar'),
                            ('rf', 'rf'), ('sop', 'sop'), ('alert', 'alerts'), ('track', 'tracking'), ('tracking', 'tracking')]:
        if kind.startswith(prefix + '_') or kind == prefix:
            return permitted(payload, feature)
    if kind.startswith('fusion'):
        return all(permitted(payload, feature) for feature in ('tracking', 'radar', 'rf', 'vms'))
    return False
