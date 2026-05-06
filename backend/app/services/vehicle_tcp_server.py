"""
Vehicle TCP Server
==================
- Receives JSON packets from the simulator on PORT 5001
- AUTO-CREATES an Asset row when device_code is not found in DB
- Throttles history inserts: one row per vehicle per 5 seconds
- Always upserts asset_live_status on every packet
- Background cleanup thread deletes positions older than 30 minutes
"""

import json
import socket
import threading
import time
import uuid as _uuid

from sqlalchemy import text

from app.database import SessionLocal

HOST = "0.0.0.0"
PORT = 5001

INSERT_THROTTLE_SECONDS = 5
RETENTION_MINUTES = 30
CLEANUP_INTERVAL_SECONDS = 300  # 5 min

# In-memory throttle tracker: asset_id → last insert monotonic time
_last_insert: dict[str, float] = {}
_last_insert_lock = threading.Lock()

# In-memory cache: device_code → asset_id  (avoids repeated SELECT on every packet)
_device_asset_cache: dict[str, str] = {}
_cache_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Background cleanup
# ---------------------------------------------------------------------------

def _cleanup_old_positions() -> None:
    while True:
        time.sleep(CLEANUP_INTERVAL_SECONDS)
        db = SessionLocal()
        try:
            result = db.execute(
                text(
                    f"DELETE FROM asset_positions "
                    f"WHERE detected_at < NOW() - INTERVAL '{RETENTION_MINUTES} minutes'"
                )
            )
            db.commit()
            if result.rowcount:
                print(f"🧹 Cleaned {result.rowcount} old position rows (>{RETENTION_MINUTES} min)")
        except Exception as exc:
            db.rollback()
            print(f"⚠️ Position cleanup error: {exc}")
        finally:
            db.close()


# ---------------------------------------------------------------------------
# Asset auto-creation
# ---------------------------------------------------------------------------

def _resolve_or_create_asset(db, device_code: str, vehicle_type: str) -> str:
    """
    Return the asset UUID string for device_code.
    If no matching asset exists, create one automatically and return its id.
    Uses an in-memory cache to avoid a SELECT on every packet.
    """
    # 1. Check in-memory cache first
    with _cache_lock:
        cached = _device_asset_cache.get(device_code)
    if cached:
        return cached

    # 2. Try DB lookup
    row = db.execute(
        text("SELECT id FROM assets WHERE device_code = :code LIMIT 1"),
        {"code": device_code},
    ).fetchone()

    if row:
        asset_id = str(row.id)
        with _cache_lock:
            _device_asset_cache[device_code] = asset_id
        return asset_id

    # 3. Auto-create the asset
    new_id = _uuid.uuid4()

    # Derive a clean display name: "VH-001" → "VH-001", "vehicle_01" → "vehicle_01"
    display_name = device_code.replace("_", " ").title() if "_" in device_code else device_code

    # Normalise type: accept "VEHICLE_ARMORED", "armored", "vehicle" etc.
    normalised_type = vehicle_type.strip().upper()
    if not normalised_type.startswith("VEHICLE_"):
        normalised_type = "VEHICLE_PATROL"   # safe default

    db.execute(
        text("""
            INSERT INTO assets (id, name, type, status, device_code)
            VALUES (:id, :name, :type, 'ACTIVE', :device_code)
            ON CONFLICT (device_code) DO NOTHING
        """),
        {
            "id":          new_id,
            "name":        display_name,
            "type":        normalised_type,
            "device_code": device_code,
        },
    )
    db.commit()

    # Re-fetch in case ON CONFLICT DO NOTHING fired (race condition)
    row = db.execute(
        text("SELECT id FROM assets WHERE device_code = :code LIMIT 1"),
        {"code": device_code},
    ).fetchone()

    asset_id = str(row.id) if row else str(new_id)
    print(f"✅ Auto-created asset '{display_name}' ({normalised_type}) for device_code={device_code!r}")

    with _cache_lock:
        _device_asset_cache[device_code] = asset_id

    return asset_id


# ---------------------------------------------------------------------------
# TCP server entry point
# ---------------------------------------------------------------------------

def start_vehicle_tcp_server() -> None:
    threading.Thread(
        target=_cleanup_old_positions,
        daemon=True,
        name="vehicle-pos-cleanup",
    ).start()

    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((HOST, PORT))
    server.listen(50)
    print(f"🚗 Vehicle TCP Server listening on {HOST}:{PORT}")

    while True:
        try:
            conn, addr = server.accept()
            print(f"✅ Vehicle connected: {addr}")
            threading.Thread(
                target=_handle_client,
                args=(conn, addr),
                daemon=True,
            ).start()
        except Exception as exc:
            print(f"⚠️ Vehicle TCP accept error: {exc}")


# ---------------------------------------------------------------------------
# Per-client handler
# ---------------------------------------------------------------------------

def _handle_client(conn: socket.socket, addr) -> None:
    buffer = ""
    try:
        while True:
            chunk = conn.recv(4096)
            if not chunk:
                print(f"❌ Vehicle disconnected: {addr}")
                break
            buffer += chunk.decode(errors="ignore")
            while "\n" in buffer:
                line, buffer = buffer.split("\n", 1)
                line = line.strip()
                if line:
                    _process_packet(line)
    except Exception as exc:
        print(f"⚠️ Vehicle socket error ({addr}): {exc}")
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Packet processor
# ---------------------------------------------------------------------------

def _process_packet(line: str) -> None:
    # ── Parse JSON ────────────────────────────────────────────────────────
    try:
        payload = json.loads(line)
    except json.JSONDecodeError as exc:
        print(f"⚠️ Invalid JSON: {exc} | raw={line[:120]}")
        return

    # ── Extract device identity ───────────────────────────────────────────
    device_code: str | None = (
        payload.get("device_code")
        or payload.get("vehicle_id")
        or payload.get("id")
    )
    if not device_code:
        print("⚠️ Packet missing device_code/vehicle_id — skipping")
        return

    # ── Extract telemetry fields ──────────────────────────────────────────
    try:
        latitude  = float(payload.get("latitude",    payload.get("lat",              0)))
        longitude = float(payload.get("longitude",   payload.get("lon",              0)))
        speed     = float(payload.get("speed_kmh",   payload.get("speed",            0)))
        heading   = float(payload.get("heading_deg", payload.get("heading",          0)))
        battery   = int(float(payload.get("battery_pct", payload.get("battery_status", 0))))
        ignition  = bool(payload.get("ignition",     payload.get("ignition_status",  False)))
        health    = str(payload.get("device_health", "OK"))
        # Accept explicit vehicle type from simulator; fall back to VEHICLE_PATROL
        vehicle_type = str(payload.get("type", payload.get("vehicle_type", "VEHICLE_PATROL")))
    except (TypeError, ValueError) as exc:
        print(f"⚠️ Packet field parse error: {exc}")
        return

    # ── DB operations ─────────────────────────────────────────────────────
    db = SessionLocal()
    try:
        # Resolve (or auto-create) the asset
        asset_id = _resolve_or_create_asset(db, device_code, vehicle_type)

        now = time.monotonic()

        # Throttled history insert
        with _last_insert_lock:
            last = _last_insert.get(asset_id, 0.0)
            should_insert = (now - last) >= INSERT_THROTTLE_SECONDS
            if should_insert:
                _last_insert[asset_id] = now

        if should_insert:
            db.execute(
                text("""
                    INSERT INTO asset_positions
                        (asset_id, location, speed_kmh, heading_deg,
                         battery_pct, ignition, device_health)
                    VALUES (
                        :asset_id,
                        ST_GeogFromText('SRID=4326;POINT(' || :lon || ' ' || :lat || ')'),
                        :speed, :heading, :battery, :ignition, :health
                    )
                """),
                {
                    "asset_id": asset_id,
                    "lat": latitude,  "lon": longitude,
                    "speed": speed,   "heading": heading,
                    "battery": battery, "ignition": ignition,
                    "health": health,
                },
            )

        # Always upsert live status
        db.execute(
            text("""
                INSERT INTO asset_live_status
                    (asset_id, location, speed_kmh, heading_deg,
                     battery_pct, ignition, online, last_seen, updated_at)
                VALUES (
                    :asset_id,
                    ST_GeogFromText('SRID=4326;POINT(' || :lon || ' ' || :lat || ')'),
                    :speed, :heading, :battery, :ignition, TRUE, NOW(), NOW()
                )
                ON CONFLICT (asset_id) DO UPDATE SET
                    location    = EXCLUDED.location,
                    speed_kmh   = EXCLUDED.speed_kmh,
                    heading_deg = EXCLUDED.heading_deg,
                    battery_pct = EXCLUDED.battery_pct,
                    ignition    = EXCLUDED.ignition,
                    online      = TRUE,
                    last_seen   = NOW(),
                    updated_at  = NOW()
            """),
            {
                "asset_id": asset_id,
                "lat": latitude,  "lon": longitude,
                "speed": speed,   "heading": heading,
                "battery": battery, "ignition": ignition,
            },
        )

        db.commit()

    except Exception as exc:
        db.rollback()
        print(f"❌ DB write error for device_code={device_code!r}: {exc}")
    finally:
        db.close()
