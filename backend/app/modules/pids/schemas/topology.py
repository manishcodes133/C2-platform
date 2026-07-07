"""Topology schema — hierarchical tree of NM → devices."""

from __future__ import annotations

from typing import List
from uuid import UUID

from pydantic import BaseModel


class TopologyNode(BaseModel):
    id: str
    kind: str                       # "network_manager" | "device" | "zone"
    label: str
    status: str
    detail: dict = {}
    children: List["TopologyNode"] = []


TopologyNode.model_rebuild()
