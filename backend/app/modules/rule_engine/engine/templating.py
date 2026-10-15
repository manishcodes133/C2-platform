"""Sandboxed Jinja2 rendering for action string params and 'template' DynamicValues.

Uses ``jinja2.sandbox.SandboxedEnvironment``, which blocks attribute access
to underscore-prefixed names — the mechanism behind the classic
``''.__class__.__mro__`` SSTI sandbox-escape chain. Rendering never raises:
a bad template, an undefined reference, or a caught sandbox violation all
produce an empty string plus a logged warning, since a broken alert title
must never crash a rule evaluation.
"""

from __future__ import annotations

import logging
from typing import Any

from jinja2 import Undefined
from jinja2.sandbox import SandboxedEnvironment

logger = logging.getLogger(__name__)

_env = SandboxedEnvironment(undefined=Undefined, autoescape=False)


def render_template(template_str: str, context: dict[str, Any]) -> str:
    if not template_str:
        return ""
    try:
        template = _env.from_string(template_str)
        return template.render(**context)
    except Exception as exc:  # SecurityError, TemplateSyntaxError, UndefinedError, ...
        logger.warning("rule_engine.template.render_failed template=%r error=%s", template_str, exc)
        return ""
