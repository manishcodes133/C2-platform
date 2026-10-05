"""
Radar Simulator Service — controllable from REST API and WebSocket.
Runs the simulator as an asyncio task that can be started/stopped/reconfigured
without restarting the server.

Scenarios:
  normal_traffic   — mixed drones, birds, slow movement
  drone_attack     — fast approaching drones, high threat
  swarm_attack     — many small drones, coordinated
  stealth_drone    — low altitude, weak signal, slow
"""
from __future__ import annotations

import asyncio
import json
import math
import random
import time
from datetime import datetime, timezone
from typing import Any

from app.logging_config import logger

PROFILES = [
    {"type": "QUADCOPTER",         "speed_min": 5,  "speed_max": 20,  "alt_min": 30,  "alt_max": 150,  "sig_min": -75, "sig_max": -45},
    {"type": "FPV_RACER",          "speed_min": 15, "speed_max": 40,  "alt_min": 10,  "alt_max": 100,  "sig_min": -80, "sig_max": -50},
    {"type": "MILITARY_UAV",       "speed_min": 20, "speed_max": 60,  "alt_min": 100, "alt_max": 500,  "sig_min": -60, "sig_max": -35},
    {"type": "LOITERING_MUNITION", "speed_min": 25, "speed_max": 80,  "alt_min": 50,  "alt_max": 300,  "sig_min": -65, "sig_max": -40},
    {"type": "NANO_DRONE",         "speed_min": 3,  "speed_max": 12,  "alt_min": 5,   "alt_max": 50,   "sig_min": -90, "sig_max": -65},
    {"type": "BIRD",               "speed_min": 5,  "speed_max": 18,  "alt_min": 20,  "alt_max": 200,  "sig_min": -95, "sig_max": -70},
]

BASE_LAT = 12.9716
BASE_LON = 77.5946


def _rand(a: float, b: float) -> float:
    return a + random.random() * (b - a)


class SimTarget:
    """One simulated radar target with realistic movement."""

    def __init__(self, track_id: str):
        self.track_id  = track_id
        profile        = random.choice(PROFILES)
        self.drone_type = profile["type"]
        self.speed_min  = profile["speed_min"]
        self.speed_max  = profile["speed_max"]

        angle      = _rand(0, 2 * math.pi)
        range_m    = _rand(2_000, 14_000)
        self.lat   = BASE_LAT + (range_m * math.cos(angle)) / 111_320
        self.lon   = BASE_LON + (range_m * math.sin(angle)) / (111_320 * math.cos(math.radians(BASE_LAT)))
        self.alt   = _rand(profile["alt_min"], profile["alt_max"])
        self.speed = _rand(profile["speed_min"], profile["speed_max"])
        self.heading = _rand(0, 360)
        self.sig   = _rand(profile["sig_min"], profile["sig_max"])
        self._age  = 0
        self._sig_min = profile["sig_min"]
        self._sig_max = profile["sig_max"]

    def step(self, dt: float = 0.1) -> None:
        self._age += 1
        rad = math.radians(self.heading)
        step = self.speed * dt
        self.lat += (step * math.cos(rad)) / 111_320
        self.lon += (step * math.sin(rad)) / (111_320 * math.cos(math.radians(self.lat)))

        if random.random() < 0.05:
            self.heading = (self.heading + _rand(-25, 25)) % 360
        if random.random() < 0.03:
            self.speed = max(self.speed_min, min(self.speed_max, self.speed + _rand(-3, 3)))

        self.alt = max(5.0, self.alt + _rand(-2, 2))
        self.sig = max(self._sig_min, min(self._sig_max, self.sig + _rand(-1.5, 1.5)))

    def to_packet(self) -> dict[str, Any]:
        return {
            "track_id":        self.track_id,
            "timestamp":       datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "lat":             round(self.lat, 6),
            "lon":             round(self.lon, 6),
            "altitude":        round(self.alt, 1),
            "speed":           round(self.speed, 2),
            "heading":         round(self.heading, 1),
            "signal_strength": round(self.sig, 1),
            "drone_type":      self.drone_type,
            "status":          "TRACKED",
        }

    def is_out_of_range(self) -> bool:
        dist_m = math.sqrt(
            ((self.lat - BASE_LAT) * 111_320) ** 2 +
            ((self.lon - BASE_LON) * 111_320 * math.cos(math.radians(BASE_LAT))) ** 2
        )
        return dist_m > 18_000 or self._age > 3000

# ── Scenario definitions ──────────────────────────────────────────────────────

SCENARIOS: dict[str, dict[str, Any]] = {
    "normal_traffic": {
        "label":       "Normal Traffic",
        "num_targets": 5,
        "rate_hz":     5.0,
        "profile_weights": [35, 25, 10, 5, 15, 10],  # matches PROFILES order
        "threat_boost": 0,
    },
    "drone_attack": {
        "label":       "Drone Attack",
        "num_targets": 8,
        "rate_hz":     10.0,
        "profile_weights": [20, 30, 25, 20, 5, 0],
        "threat_boost": 2,   # force targets toward base
    },
    "swarm_attack": {
        "label":       "Swarm Attack",
        "num_targets": 15,
        "rate_hz":     8.0,
        "profile_weights": [40, 20, 5, 5, 30, 0],
        "threat_boost": 1,
    },
    "stealth_drone": {
        "label":       "Stealth Drone",
        "num_targets": 2,
        "rate_hz":     3.0,
        "profile_weights": [10, 5, 5, 5, 75, 0],
        "threat_boost": 1,
    },
}

# ── Simulator state ───────────────────────────────────────────────────────────

class SimulatorConfig:
    def __init__(self) -> None:
        self.num_targets: int   = 5
        self.rate_hz:     float = 5.0
        self.scenario:    str   = "normal_traffic"
        self.noise_level: str   = "medium"   # low | medium | high
        self.speed_mult:  float = 1.0        # speed multiplier

    def to_dict(self) -> dict[str, Any]:
        return {
            "num_targets": self.num_targets,
            "rate_hz":     self.rate_hz,
            "scenario":    self.scenario,
            "noise_level": self.noise_level,
            "speed_mult":  self.speed_mult,
        }


class SimulatorState:
    def __init__(self) -> None:
        self.running:       bool  = False
        self.task:          asyncio.Task | None = None
        self.packets_sent:  int   = 0
        self.targets_active: int  = 0
        self.started_at:    str | None = None
        self.last_packet_at: str | None = None
        self.error:         str | None = None
        self.config         = SimulatorConfig()

    def to_dict(self) -> dict[str, Any]:
        return {
            "running":        self.running,
            "packets_sent":   self.packets_sent,
            "targets_active": self.targets_active,
            "started_at":     self.started_at,
            "last_packet_at": self.last_packet_at,
            "error":          self.error,
            "config":         self.config.to_dict(),
            "scenario_label": SCENARIOS.get(self.config.scenario, {}).get("label", "Unknown"),
        }


_state = SimulatorState()


# ── Scenario-aware target factory ─────────────────────────────────────────────

def _make_target(track_id: str, scenario: str, threat_boost: int) -> SimTarget:
    """Create a target with scenario-specific profile weighting."""
    sc = SCENARIOS.get(scenario, SCENARIOS["normal_traffic"])
    weights = sc["profile_weights"]
    profile = random.choices(PROFILES, weights=weights)[0]

    t = SimTarget.__new__(SimTarget)
    t.track_id   = track_id
    t.drone_type = profile["type"]
    t.speed_min  = profile["speed_min"]
    t.speed_max  = profile["speed_max"]

    # Threat boost: start closer to base
    range_max = 14_000 if threat_boost == 0 else 8_000 - threat_boost * 2_000
    range_max = max(2_000, range_max)

    angle   = _rand(0, 2 * math.pi)
    range_m = _rand(1_000, range_max)
    t.lat   = BASE_LAT + (range_m * math.cos(angle)) / 111_320
    t.lon   = BASE_LON + (range_m * math.sin(angle)) / (111_320 * math.cos(math.radians(BASE_LAT)))
    t.alt   = _rand(profile["alt_min"], profile["alt_max"])
    t.speed = _rand(profile["speed_min"], profile["speed_max"])

    # Threat boost: heading toward base
    if threat_boost > 0:
        bearing = math.degrees(math.atan2(BASE_LON - t.lon, BASE_LAT - t.lat))
        t.heading = (bearing + _rand(-20, 20)) % 360
    else:
        t.heading = _rand(0, 360)

    t.sig      = _rand(profile["sig_min"], profile["sig_max"])
    t._age     = 0
    t._sig_min = profile["sig_min"]
    t._sig_max = profile["sig_max"]
    return t


# ── Core simulation loop ──────────────────────────────────────────────────────

async def _sim_loop() -> None:
    """
    Internal simulation loop — connects to TCP server and streams packets.
    Reads config from _state.config dynamically (hot-reload on config change).
    """
    from app.radar.tcp_server import RADAR_TCP_HOST, RADAR_TCP_PORT

    host = "127.0.0.1"   # loopback — simulator runs in same container
    port = RADAR_TCP_PORT

    _state.error = None
    logger.info("simulator_service", extra={"event": "connecting", "host": host, "port": port})

    # Connect with retry
    writer = None
    for attempt in range(10):
        try:
            _, writer = await asyncio.open_connection(host, port)
            logger.info("simulator_service", extra={"event": "connected"})
            break
        except (ConnectionRefusedError, OSError) as exc:
            if attempt == 9:
                _state.error = f"Cannot connect to TCP server: {exc}"
                _state.running = False
                return
            await asyncio.sleep(1)

    targets: list[SimTarget] = []
    tid_seq = 0

    try:
        while _state.running:
            cfg = _state.config
            sc  = SCENARIOS.get(cfg.scenario, SCENARIOS["normal_traffic"])
            interval = 1.0 / max(cfg.rate_hz, 0.5)
            tick_start = time.monotonic()

            # Spawn targets up to configured count
            while len(targets) < cfg.num_targets:
                t = _make_target(f"SIM_{tid_seq:04d}", cfg.scenario, sc["threat_boost"])
                targets.append(t)
                tid_seq += 1

            # Noise factor
            noise = {"low": 0.3, "medium": 1.0, "high": 2.5}.get(cfg.noise_level, 1.0)

            for t in targets:
                t.step(dt=interval * cfg.speed_mult)
                pkt = t.to_packet()
                # Apply noise
                if noise > 1.0:
                    pkt["lat"]   += _rand(-0.0001, 0.0001) * noise
                    pkt["lon"]   += _rand(-0.0001, 0.0001) * noise
                    pkt["speed"] = max(0, pkt["speed"] + _rand(-noise, noise))

                line = json.dumps(pkt) + "\n"
                try:
                    writer.write(line.encode())
                    await writer.drain()
                    _state.packets_sent += 1
                    _state.last_packet_at = datetime.now(timezone.utc).isoformat()
                except (BrokenPipeError, ConnectionResetError, OSError) as exc:
                    _state.error = f"TCP write error: {exc}"
                    _state.running = False
                    return

            # Trim out-of-range targets
            targets = [t for t in targets if not t.is_out_of_range()]
            # Trim to configured count
            if len(targets) > cfg.num_targets:
                targets = targets[:cfg.num_targets]

            _state.targets_active = len(targets)

            elapsed = time.monotonic() - tick_start
            await asyncio.sleep(max(0.0, interval - elapsed))

    finally:
        if writer:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
        _state.running = False
        _state.targets_active = 0
        logger.info("simulator_service", extra={"event": "stopped", "sent": _state.packets_sent})


# ── Public control API ────────────────────────────────────────────────────────

async def start_simulator(config: dict[str, Any] | None = None) -> dict[str, Any]:
    """Start the simulator. Applies config if provided."""
    if _state.running:
        return {"status": "already_running", **_state.to_dict()}

    if config:
        _apply_config(config)

    _state.running      = True
    _state.packets_sent = 0
    _state.started_at   = datetime.now(timezone.utc).isoformat()
    _state.error        = None
    _state.task         = asyncio.create_task(_sim_loop(), name="radar-simulator")

    logger.info("simulator_service", extra={"event": "started", "config": _state.config.to_dict()})
    return {"status": "started", **_state.to_dict()}


async def stop_simulator() -> dict[str, Any]:
    """Stop the simulator gracefully."""
    _state.running = False
    if _state.task and not _state.task.done():
        _state.task.cancel()
        try:
            await _state.task
        except asyncio.CancelledError:
            pass
    _state.task = None
    logger.info("simulator_service", extra={"event": "stopped"})
    return {"status": "stopped", **_state.to_dict()}


async def reset_simulator() -> dict[str, Any]:
    """Stop, reset stats, and clear config to defaults."""
    await stop_simulator()
    _state.packets_sent   = 0
    _state.targets_active = 0
    _state.started_at     = None
    _state.last_packet_at = None
    _state.error          = None
    _state.config         = SimulatorConfig()
    return {"status": "reset", **_state.to_dict()}


def update_config(config: dict[str, Any]) -> dict[str, Any]:
    """Hot-update config while simulator is running."""
    _apply_config(config)
    return {"status": "updated", **_state.to_dict()}


def get_status() -> dict[str, Any]:
    return _state.to_dict()


def _apply_config(config: dict[str, Any]) -> None:
    cfg = _state.config
    if "num_targets" in config:
        cfg.num_targets = max(1, min(30, int(config["num_targets"])))
    if "rate_hz" in config:
        cfg.rate_hz = max(0.5, min(20.0, float(config["rate_hz"])))
    if "scenario" in config and config["scenario"] in SCENARIOS:
        cfg.scenario = config["scenario"]
    if "noise_level" in config and config["noise_level"] in ("low", "medium", "high"):
        cfg.noise_level = config["noise_level"]
    if "speed_mult" in config:
        cfg.speed_mult = max(0.1, min(5.0, float(config["speed_mult"])))
