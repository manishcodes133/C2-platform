"""Action handlers, self-registered into the ACTIONS registry on import."""

from .registry import ACTIONS, action, run_action
from . import create_alert as _create_alert  # noqa: F401 — registers 'create_alert'
from . import notify as _notify  # noqa: F401 — registers 'notify'
from . import attach_sop as _attach_sop  # noqa: F401 — registers 'attach_sop'

__all__ = ["ACTIONS", "action", "run_action"]
