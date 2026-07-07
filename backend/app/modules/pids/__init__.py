"""
PIDS Module — Perimeter Intrusion Detection System
====================================================

Integrates with Senstar Network Manager (NM) via the Network Manager
Interface (NMI) TCP/IP protocol. The client connects to port 849 + Unit ID
(1..10), speaks the raw NMI wire format defined in Senstar app note
00DA0209-001, and produces typed events that the event processor writes to
the database and broadcasts to WebSocket subscribers.
"""
