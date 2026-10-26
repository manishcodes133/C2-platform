"""Assignable permissions for the current feature catalog. No implicit role grants."""
from app.licensing.catalog import FEATURES


def permission_catalog():
    return [{'resource': feature, 'action': action, 'scope': 'GLOBAL'}
            for feature in FEATURES for action in ('read', 'write')]
