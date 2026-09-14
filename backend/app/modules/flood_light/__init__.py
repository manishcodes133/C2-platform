"""
Flood Light Module
==================
ModEdge Floodlight Gateway management for the C2 Platform.

Provides:
  - Gateway registration and status tracking
  - Individual floodlight ON/OFF, brightness, fencing configuration
  - Group/zone provisioning and control
  - MQTT communication with ModEdge gateways (DYNASAS/lighting/... topics)
  - Telemetry ingestion and real-time WebSocket push
  - Command correlation (REST request_id ↔ MQTT ack)
  - Fence zone → light group trigger integration

MQTT spec: DYNASAS/lighting/{site_id}/{gateway_id}
"""
