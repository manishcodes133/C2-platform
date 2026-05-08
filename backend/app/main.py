import asyncio
import threading

from fastapi import FastAPI, HTTPException ,WebSocket
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi.extension import _rate_limit_exceeded_handler
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text



import app.models
from app.config import settings
from app.core.app_lifecycle import initialize_runtime_services, shutdown_runtime_services
from app.core.db_bootstrap import bootstrap_database
from app.core.rate_limiter import limiter
from app.core.websocket_manager import manager
from app.core.signal_stream_hub import signal_stream_hub
from app.database import engine
from app.routers import (
    alerts_router,
    sop_router,
    assets_router,
    vehicle_router,
    audit_router,
    auth_router,
    cdr_router,
    crfs_router,
    decodio_router,
    direction_finder_router,
    geospatial_router,
    jammer_control_router,
    jammer_router,
    permissions_router,
    reports_router,
    rf_router,
    roles_router,
    signal_router,
    sms_router,
    telecom_router,
    tcp_listener_router,
    users_router,
)
from app.routers.websocket_router import router as websocket_router
from app.routers.signal_stream_router import router as signal_stream_router
from app.services.tcp_server import start_tcp_server
from app.services.vehicle_tcp_server import start_vehicle_tcp_server
from app.services.signal_analyzer_tcp_ingest import start_signal_analyzer_tcp_server
from app.integrations.kafka.kafka_consumer import kafka_listener
from app.core.vehicle_ws_manager import vehicle_ws_manager

from app.routers import tactical_router # Import tactical_router for geofencing and device tracking endpoints

app = FastAPI(title="C2 Platform")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_origin_regex=settings.BACKEND_CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(alerts_router.router)
app.include_router(sop_router.router)
app.include_router(users_router.router)
app.include_router(roles_router.router)
app.include_router(permissions_router.router)
app.include_router(assets_router.router)
app.include_router(vehicle_router.router)
app.include_router(rf_router.router)
app.include_router(reports_router.router)
app.include_router(decodio_router.router)
app.include_router(audit_router.router)
app.include_router(jammer_router.router)
app.include_router(jammer_control_router.router)
app.include_router(direction_finder_router.router)
app.include_router(sms_router.router)
app.include_router(telecom_router.router)
app.include_router(tcp_listener_router.router)
app.include_router(geospatial_router.router)
app.include_router(crfs_router.router)
app.include_router(websocket_router)
app.include_router(signal_stream_router)
app.include_router(cdr_router.router)
app.include_router(signal_router.router)

app.include_router(tactical_router.router) # Tactical endpoints for geofencing and device tracking

from app.config import settings
print(settings.DATABASE_URL)


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz")
async def readyz() -> dict[str, object]:
    checks: dict[str, str] = {}

    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database not ready: {exc}")

    tcp_listener_service = getattr(app.state, "tcp_listener_service", None)
    if tcp_listener_service is not None and tcp_listener_service.enabled:
        running = bool(tcp_listener_service.get_health_snapshot().get("running"))
        checks["tcp_listener"] = "ok" if running else "not_running"
        if not running:
            raise HTTPException(status_code=503, detail="TCP listener service not running")

    crfs_ingest_service = getattr(app.state, "crfs_ingest_service", None)
    if crfs_ingest_service is not None and crfs_ingest_service.enabled:
        running = bool(crfs_ingest_service.health_snapshot().get("running"))
        checks["crfs_ingest"] = "ok" if running else "not_running"
        if not running:
            raise HTTPException(status_code=503, detail="CRFS ingest service not running")

    return {"status": "ready", "checks": checks}


@app.on_event("startup")
async def startup_services() -> None:
    manager.loop = asyncio.get_running_loop()
    signal_stream_hub.loop = asyncio.get_running_loop()

    async with engine.begin() as conn:
        await bootstrap_database(conn)

    await initialize_runtime_services(app)
    # threading.Thread(target=start_tcp_server, daemon=True).start()
    threading.Thread(target=start_signal_analyzer_tcp_server, daemon=True).start()
    threading.Thread(target=start_vehicle_tcp_server, daemon=True).start()

    asyncio.create_task(kafka_listener())

# @app.on_event("startup")
# async def startup_services() -> None:
#     manager.loop = asyncio.get_running_loop()

#     async with engine.begin() as conn:
#         await bootstrap_database(conn)

#     await initialize_runtime_services(app)

#     # 🔥 START DB WORKER (MANDATORY)
#     asyncio.create_task(db_worker())

#     # 🔥 START TCP SERVER
#     threading.Thread(target=start_tcp_server, daemon=True).start()


@app.on_event("shutdown")
async def shutdown_services() -> None:
    await shutdown_runtime_services(app)



# ===============================
# WEBSOCKET: ALERTS (existing)
# ===============================
@app.websocket("/ws/alerts")
async def websocket_alerts(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)


# ===============================
# 🔥 NEW WEBSOCKET: RF STREAM
# ===============================
@app.websocket("/ws/rf")
async def websocket_rf(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)




# ===============================
# 🔥 NEW WEBSOCKET: ASSETS
# ===============================
@app.websocket("/ws/assets")
async def websocket_assets(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except:
        manager.disconnect(websocket)

# # ===============================
# # 🔥 NEW WEBSOCKET: ASSETS
# # ===============================
# @app.websocket("/ws/assets")
# async def websocket_assets(websocket: WebSocket):
#     await manager.connect(websocket)
#     try:
#         while True:
#             await websocket.receive_text()
#     except:
#         manager.disconnect(websocket)


# ===============================
# 🚗 WEBSOCKET: VEHICLE LIVE FEED
# ===============================
@app.websocket("/ws/vehicles")
async def websocket_vehicles(websocket: WebSocket):
    from app.database import AsyncSessionLocal
    from app.services.vehicle_service import get_live_vehicles
    from starlette.websockets import WebSocketState
    from starlette.websockets import WebSocketDisconnect

    await vehicle_ws_manager.connect(websocket)
    try:
        while True:
            # Exit immediately if the client is no longer connected
            if websocket.client_state != WebSocketState.CONNECTED:
                break

            try:
                async with AsyncSessionLocal() as db:
                    rows = await get_live_vehicles(db)

                payload = [
                    {
                        "asset_id":    str(r["asset_id"]),
                        "name":        r["name"],
                        "type":        r["type"],
                        "lat":         r["lat"],
                        "lon":         r["lon"],
                        "speed_kmh":   r["speed_kmh"],
                        "heading_deg": r["heading_deg"],
                        "battery_pct": r["battery_pct"],
                        "ignition":    r["ignition"],
                        "online":      r["online"],
                        "last_seen":   r["last_seen"].isoformat() if r["last_seen"] else None,
                        "updated_at":  r["updated_at"].isoformat() if r.get("updated_at") else None,
                    }
                    for r in rows
                    if r["lat"] is not None and r["lon"] is not None
                ]

                # Final state guard before send
                if websocket.client_state == WebSocketState.CONNECTED:
                    await websocket.send_json(payload)

            except WebSocketDisconnect:
                break
            except Exception as exc:
                # DB / serialisation error — log, do not kill the connection
                print(f"⚠️ WS vehicle push error: {exc}")

            await asyncio.sleep(2)

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        vehicle_ws_manager.disconnect(websocket)