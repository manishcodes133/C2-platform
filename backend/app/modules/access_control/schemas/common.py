"""Shared Pydantic base for Access Control read/write schemas.

Every *read* schema serialises in **camelCase**. That is a deliberate
departure from the snake_case used by other modules in this backend: the
Access Control operator page already defines its own TypeScript interfaces
(``AccessDoor``, ``ZoneDetail``, ``GISBuilding``, ``AccessEvent``), and
matching them exactly means the page can be wired to the API without
rewriting a single line of its JSX.

FastAPI serialises by alias by default, so returning these models from a
route emits camelCase automatically. ``populate_by_name=True`` keeps
snake_case construction working server-side.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


def to_camel(snake: str) -> str:
    head, *rest = snake.split("_")
    return head + "".join(word.capitalize() for word in rest)


class CamelModel(BaseModel):
    """Base for schemas the operator page consumes directly."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class SnakeModel(BaseModel):
    """Base for internal/admin schemas that follow the platform convention."""

    model_config = ConfigDict(from_attributes=True)
