"""Action registry — pluggable handlers dispatched by ``node.data.type``.

Each handler is ``async def handler(params: dict, context: dict, db) -> Any``.
Register one with ``@action("name")``; ``create_alert.py`` and ``notify.py``
self-register via the import side effects in ``actions/__init__.py``.
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

ActionHandler = Callable[..., Awaitable[Any]]
ACTIONS: dict[str, ActionHandler] = {}


def action(name: str):
    def decorator(fn: ActionHandler) -> ActionHandler:
        ACTIONS[name] = fn
        return fn

    return decorator


async def run_action(action_type: str, params: dict[str, Any], context: dict[str, Any], db: Any) -> Any:
    handler = ACTIONS.get(action_type)
    if handler is None:
        raise ValueError(f"Unknown action type: {action_type}")
    return await handler(params=params, context=context, db=db)
