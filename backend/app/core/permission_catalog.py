"""Assignable permissions for the current feature catalog. No implicit role grants."""
from app.core.route_features import FEATURES


def permission_catalog():
    return [{'resource': feature, 'action': action, 'scope': 'GLOBAL'}
            for feature in FEATURES for action in ('read', 'write')]
