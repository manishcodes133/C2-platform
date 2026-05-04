"""
Vehicle TCP Server
==================
- Receives JSON packets from the simulator on PORT 5001
- Throttles inserts: only writes a new history row if >= 5 seconds have
  passed since the last insert for that asset (prevents DB flooding)
- Upserts asset_live_status on every packet (always fresh)
- Background cleanup thread runs every 5 minutes and deletes
  asset_positions rows older than 30 minutes
"""

import json
import socket
import threading
import time

from sqlalchemy import text

from app.database import SessionLocal

HOST = "0.0.0.0"
PORT = 5001

# Throttle: minimum seconds between history inserts per vehicle
INSERT_THROTTLE_SECONDS = 5

# Retention: keep only last N minutes of history
RETENTION_MINUTES = 30

# Cleanup interval
CLEANUP_INTERVAL_SECONDS = 300  # 5 minutes

# In-memory last-insert timestamp per asset_id
_last_insert: dict[str, float] = {}
_last_insert_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Cleanup thread
# ---------------------------------------------------------------------------

def _cleanup_old_positions():
    """Delete asset_positions rows older than RETENTION_MINUTES."""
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
            deleted = result.rowcount
            if deleted:
                print(f"🧹 Cleaned up {deleted} old position rows (>{RETENTION_MINUTES} min)")
        except Exception as e:
            db.rollback()
            print(f"⚠️ Position cleanup error: {e}")
        finally:
            db.close()


# ---------------------------------------------------------------------------
# TCP server
# ---------------------------------------------------------------------------

def start_vehicle_tcp_server():
    # Start background cleanup thread
    threading.Thread(target=_cleanup_old_positions, daemon=True, name="vehicle-pos-cleanup").start()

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
        except Exception as e:
            print(f"⚠️ Vehicle TCP accept error: {e}")


def _handle_client(conn: socket.socket, addr):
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
    except Exception as e:
        print(f"⚠️ Vehicle socket error ({addr}): {e}")
    finally:
        conn.close()


def _process_packet(line: str):
    try:
        payload = json.loads(line)
    except json.JSONDecodeError as e:
        print(f"⚠️ Invalid JSON packet: {e} | raw={line[:120]}")
        return

    # Accept both field name conventions from simulator
    device_code = (
        payload.get("device_code")
        or payload.get("vehicle_id")
        or payload.get("id")
    )
    if not device_code:
        print("⚠️ Packet missing device_code/vehicle_id — skipping")
        return

    try:
        latitude  = float(payload.get("latitude",  payload.get("lat",  0)))
        longitude = float(payload.get("longitude", payload.get("lon",  0)))
        speed     = float(payload.get("speed_kmh", payload.get("speed", 0)))
        heading   = float(payload.get("heading_deg", payload.get("heading", 0)))
        battery   = int(float(payload.get("battery_pct", payload.get("battery_status", 0))))
        ignition  = bool(payload.get("ignition", payload.get("ignition_status", False)))
        health    = str(payload.get("device_health", "OK"))
    except (TypeError, ValueError) as e:
        print(f"⚠️ Packet field parse error: {e}")
        return

    db = SessionLocal()
    try:
        # Resolve asset by device_code
        row = db.execute(
            text("SELECT id FROM assets WHERE device_code = :code LIMIT 1"),
            {"code": device_code},
        ).fetchone()

        if not row:
            print(f"⚠️ No asset found for device_code={device_code!r} — skipping")
            return

        asset_id = str(row.id)
        now = time.monotonic()

        # ── Throttled history insert ──────────────────────────────────────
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
                    "lat": latitude, "lon": longitude,
                    "speed": speed, "heading": heading,
                    "battery": battery, "ignition": ignition,
                    "health": health,
                },
            )

        # ── Always upsert live status ─────────────────────────────────────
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
                "lat": latitude, "lon": longitude,
                "speed": speed, "heading": heading,
                "battery": battery, "ignition": ignition,
            },
        )

        db.commit()

    except Exception as e:
        db.rollback()
        print(f"❌ DB write error for device_code={device_code}: {e}")
    finally:
        db.close()
