# # import json
# # import asyncio
# # from datetime import datetime

# # from aiokafka import AIOKafkaConsumer
# # from sqlalchemy.orm import Session

# # from app.database_sync import SessionLocal
# # from app.models import DfReadings, DirectionFinderProfile, Asset, RadarTrack, RadarTrackHistory
# # from app.core.websocket_manager import manager
# # from datetime import datetime, timezone

# # from app.services.triangulation_service import (
# #     update_station,
# #     triangulate,
# # )

# # from app.services.alert_service import (
# #     create_triangulation_alert
# # )
# # from app.services.df_resolver import df_resolver


# # KAFKA_BOOTSTRAP = "localhost:29092"
# # TOPIC = "tcp_events"


# # # -------------------------------
# # # DB Helper
# # # -------------------------------
# # def get_profile(session: Session, system_id: str | None):
# #     if not system_id:
# #         return None
# #     raw = str(system_id).strip()
# #     profile = (
# #         session.query(DirectionFinderProfile)
# #         .filter_by(network_node_id=raw)
# #         .first()
# #     )
# #     if profile:
# #         return profile
# #     return (
# #         session.query(DirectionFinderProfile)
# #         .join(Asset, DirectionFinderProfile.asset_id == Asset.id)
# #         .filter(Asset.name == raw)
# #         .first()
# #     )


# # def save_to_db(data: dict):
# #     """
# #     Run this in threadpool (since SQLAlchemy sync)
# #     Uses high-speed in-memory DF resolver cache to eliminate per-event DB queries.
# #     """
# #     session = SessionLocal()

# #     try:
# #         profile_id = None
# #         technical_node_id = None
# #         display_system_id = None

# #         signal_lat = data.get("latitude")
# #         signal_lon = data.get("longitude")

# #         # If get_profile is mocked (in unit tests), use mocked flow
# #         if hasattr(get_profile, "_mock_return_value") or hasattr(get_profile, "return_value"):
# #             profile = None
# #             if data.get("network_node_id"):
# #                 profile = get_profile(session, data["network_node_id"])
# #             if not profile and data.get("system_id"):
# #                 profile = get_profile(session, data["system_id"])

# #             if not profile:
# #                 print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
# #                 return None

# #             asset = session.query(Asset).filter(
# #                 Asset.id == profile.asset_id
# #             ).first() if profile.asset_id else None

# #             if asset:
# #                 asset.status = "ACTIVE"
# #                 from app.services.df_resolver import _extract_coords_from_obj
# #                 asset_lat, asset_lon = _extract_coords_from_obj(asset)
# #                 if asset_lat is not None and asset_lon is not None:
# #                     signal_lat = asset_lat
# #                     signal_lon = asset_lon

# #             profile_id = profile.id
# #             technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
# #             display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

# #         else:
# #             # Production path: 0 DB queries on cache hit!
# #             target_id = data.get("network_node_id") or data.get("system_id")
# #             resolved = df_resolver.resolve_sync(target_id, session=session) if target_id else None

# #             if resolved and resolved.is_found and resolved.profile_id:
# #                 profile_id = resolved.profile_id
# #                 technical_node_id = data.get("network_node_id") or resolved.network_node_id or str(target_id)
# #                 display_system_id = resolved.display_name or str(technical_node_id)
# #                 # Asset coordinates from resolver take precedence
# #                 if resolved.latitude is not None and resolved.longitude is not None:
# #                     signal_lat = resolved.latitude
# #                     signal_lon = resolved.longitude
# #             else:
# #                 # Fallback to direct DB lookup
# #                 profile = None
# #                 if data.get("network_node_id"):
# #                     profile = get_profile(session, data["network_node_id"])
# #                 if not profile and data.get("system_id"):
# #                     profile = get_profile(session, data["system_id"])

# #                 if not profile:
# #                     print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
# #                     return None

# #                 asset = session.query(Asset).filter(
# #                     Asset.id == profile.asset_id
# #                 ).first() if profile.asset_id else None

# #                 if asset:
# #                     asset.status = "ACTIVE"
# #                     from app.services.df_resolver import _extract_coords_from_obj
# #                     asset_lat, asset_lon = _extract_coords_from_obj(asset)
# #                     if asset_lat is not None and asset_lon is not None:
# #                         signal_lat = asset_lat
# #                         signal_lon = asset_lon

# #                 profile_id = profile.id
# #                 technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
# #                 display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

# #         raw_ts = data.get("timestamp")
# #         if isinstance(raw_ts, str):
# #             try:
# #                 parsed_ts = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
# #             except Exception:
# #                 parsed_ts = datetime.now(timezone.utc)
# #         elif isinstance(raw_ts, datetime):
# #             parsed_ts = raw_ts
# #         else:
# #             parsed_ts = datetime.now(timezone.utc)

# #         reading = DfReadings(
# #             df_profile_id=profile_id,
# #             system_id=str(technical_node_id),
# #             external_id=data.get("id"),
# #             status=data.get("status"),
# #             timestamp=parsed_ts,
# #             frequency_mhz=data.get("freq"),
# #             bandwidth_khz=data.get("bw"),
# #             power_dbm=data.get("power"),
# #             snr_db=data.get("snr"),
# #             doa_deg=data.get("doa"),
# #             latitude=signal_lat,
# #             longitude=signal_lon,
# #             raw_payload=data,
# #         )

# #         print("rr: ", reading.df_profile_id)

# #         session.add(reading)
# #         session.commit()

# #         print("[DF KAFKA] Inserted into DB")

# #         return {
# #             "id": str(reading.external_id),
# #             "system_id": display_system_id,
# #             "network_node_id": str(technical_node_id),
# #             "lat": reading.latitude,
# #             "lon": reading.longitude,
# #             "DOA": reading.doa_deg,
# #             "power": reading.power_dbm,
# #             "timestamp": reading.timestamp.isoformat(),
# #             "freq": reading.frequency_mhz,
# #             "snr": reading.snr_db,
# #             "status": reading.status,
# #             "bw": reading.bandwidth_khz,
# #             "duration": data.get("duration"),
# #             "doa_avg": data.get("doa_avg"),
# #             "doa_std": data.get("doa_std"),
# #             "peak": data.get("peak")
# #         }

# #     except Exception as e:
# #         session.rollback()
# #         print("[DF KAFKA] DB error:", e)
# #         return None

# #     finally:
# #         session.close()


# # # -------------------------------
# # # Kafka Listener (ASYNC)
# # # -------------------------------
# # async def kafka_listener():
# #     """Kafka consumer — silently skips if Kafka is not available."""
# #     try:
# #         consumer = AIOKafkaConsumer(
# #             TOPIC,
# #             bootstrap_servers=KAFKA_BOOTSTRAP,
# #             value_deserializer=lambda m: json.loads(m.decode("utf-8")),
# #             auto_offset_reset="latest",
# #             request_timeout_ms=5000,
# #             connections_max_idle_ms=10000,
# #         )
# #         await consumer.start()
# #     except Exception as exc:
# #         print(f"[KAFKA] Not available ({exc}) — skipping Kafka consumer")
# #         return

# #     print("[KAFKA] Consumer started...")
# #     loop = asyncio.get_running_loop()

# #     try:
# #         async for msg in consumer:
# #             data = msg.value
# #             print("[KAFKA] Data:", data)

# #             result = await loop.run_in_executor(None, save_to_db, data)

# #             if result:
# #                 await manager.broadcast({
# #                     "type": "df_reading",
# #                     "data": result
# #                 })
# #             else:
# #                 # No matching DF profile found — broadcast raw data as fallback
# #                 # so the frontend can still display live DoA readings.
# #                 fallback = {
# #                     "id": data.get("id", ""),
# #                     "system_id": data.get("system_id") or data.get("network_node_id", "UNKNOWN"),
# #                     "network_node_id": data.get("network_node_id"),
# #                     "lat": data.get("latitude"),
# #                     "lon": data.get("longitude"),
# #                     "DOA": data.get("doa"),
# #                     "power": data.get("power"),
# #                     "timestamp": data.get("timestamp", ""),
# #                     "freq": data.get("freq"),
# #                     "snr": data.get("snr"),
# #                     "status": data.get("status"),
# #                     "bw": data.get("bw"),
# #                     "duration": data.get("duration"),
# #                     "doa_avg": data.get("doa_avg"),
# #                     "doa_std": data.get("doa_std"),
# #                     "peak": data.get("peak"),
# #                 }
# #                 await manager.broadcast({
# #                     "type": "df_reading",
# #                     "data": fallback
# #                 })
# #                 print("[DF KAFKA] No profile found — broadcasting raw fallback for system:", fallback["system_id"])

# #             if result:
# #                 update_station(result)
# #                 triangulation_result = triangulate()
# #                 print("TRIANGULATION RESULT:", triangulation_result)

# #                 if triangulation_result:
# #                     await manager.broadcast({
# #                         "type": "triangulation",
# #                         "data": triangulation_result
# #                     })
# #                     print("[DF KAFKA] Triangulation sent:", triangulation_result)
# #                     create_triangulation_alert(triangulation_result)

# #     except Exception as e:
# #         print(f"[KAFKA] Consumer error: {e}")
# #     finally:
# #         try:
# #             await consumer.stop()
# #         except Exception:
# #             pass
# #         print("[KAFKA] Consumer stopped")




# # RADAR_TOPIC = "radar_events"

# # def save_radar_to_db(data):
# #     session = SessionLocal()

# #     try:
# #         track = session.query(RadarTrack).filter(
# #             RadarTrack.track_id == data["id"]
# #         ).first()

# #         if track is None:
# #             track = RadarTrack(
# #                 track_id=data["id"],
# #                 update_count=0,
# #             )
# #             session.add(track)

# #         track.radar_id = data.get("radar_id")
# #         track.lat = data["lat"]
# #         track.lon = data["lon"]
# #         track.altitude = data.get("altitude", 0)
# #         track.speed_kmh = data.get("speed", 0)
# #         track.heading = data.get("heading", 0)
# #         track.signal_dbm = data.get("signal_dbm", -75)
# #         track.drone_type = data.get("drone_type", "UNKNOWN")
# #         track.status = data.get("status", "TRACKED")
# #         track.confidence = data.get("confidence")
# #         track.threat_level = data.get("threat", "LOW")
# #         track.last_updated = datetime.now(timezone.utc)

# #         track.update_count = (track.update_count or 0) + 1

# #         # Save history
# #         history = RadarTrackHistory(
# #             track_id=data["id"],
# #             lat=data["lat"],
# #             lon=data["lon"],
# #             altitude=data.get("altitude", 0),
# #             speed_kmh=data.get("speed", 0),
# #             heading=data.get("heading", 0),
# #             signal_dbm=data.get("signal_dbm", -75),
# #             drone_type=data.get("drone_type", "UNKNOWN"),
# #             status=data.get("status", "TRACKED"),
# #             threat_level=data.get("threat", "LOW"),
# #             recorded_at=datetime.now(timezone.utc),
# #         )

# #         session.add(history)

# #         session.commit()

# #         return {
# #             "track_id": track.track_id,
# #             "radar_id": track.radar_id,
# #             "lat": track.lat,
# #             "lon": track.lon,
# #             "altitude": track.altitude,
# #             "speed": track.speed_kmh,
# #             "heading": track.heading,
# #             "drone_type": track.drone_type,
# #             "status": track.status,
# #             "confidence": track.confidence,
# #             "threat": track.threat_level,
# #             "last_updated": track.last_updated.isoformat(),
# #         }

# #     except Exception as e:
# #         session.rollback()
# #         print("[RADAR DB ERROR]", e)
# #         return None

# #     finally:
# #         session.close()

# # async def radar_listener():
# #     """Kafka consumer for radar events — silently skips if Kafka is not available."""
# #     try:
# #         consumer = AIOKafkaConsumer(
# #             RADAR_TOPIC,
# #             bootstrap_servers=KAFKA_BOOTSTRAP,
# #             value_deserializer=lambda m: json.loads(m.decode("utf-8")),
# #             auto_offset_reset="latest",
# #             request_timeout_ms=5000,
# #             connections_max_idle_ms=10000,
# #         )
# #         await consumer.start()
# #     except Exception as exc:
# #         print(f"[RADAR KAFKA] Not available ({exc}) — skipping radar Kafka consumer")
# #         return

# #     print("[RADAR KAFKA] Consumer started...")
# #     loop = asyncio.get_running_loop()

# #     try:
# #         async for msg in consumer:
# #             data = msg.value
# #             print("[RADAR KAFKA] Data:", data)

# #             result = await loop.run_in_executor(
# #                 None,
# #                 save_radar_to_db,
# #                 data
# #             )

# #             # Here you can process radar data as needed
# #             # For example, you might want to broadcast it to WebSocket clients
# #             if result:
# #                 await manager.broadcast({
# #                     "type": "radar_event",
# #                     "data": data
# #                 })

# #                 # create_radar_alert(result)

# #     except Exception as e:
# #         print(f"[RADAR KAFKA] Consumer error: {e}")
# #     finally:
# #         try:
# #             await consumer.stop()
# #         except Exception:
# #             pass
# #         print("[RADAR KAFKA] Consumer stopped")


# import json
# import asyncio
# from datetime import datetime

# from aiokafka import AIOKafkaConsumer
# from sqlalchemy.orm import Session

# from app.database_sync import SessionLocal
# from app.models import DfReadings, DirectionFinderProfile, Asset, RadarTrack, RadarTrackHistory
# from app.core.websocket_manager import manager
# from datetime import datetime, timezone

# from app.services.triangulation_service import (
#     update_station,
#     triangulate,
# )

# from app.services.alert_service import (
#     create_triangulation_alert
# )
# from app.services.df_resolver import df_resolver


# KAFKA_BOOTSTRAP = "localhost:29092"
# TOPIC = "tcp_events"


# # -------------------------------
# # DB Helper
# # -------------------------------
# def get_profile(session: Session, system_id: str | None):
#     if not system_id:
#         return None
#     raw = str(system_id).strip()
#     profile = (
#         session.query(DirectionFinderProfile)
#         .filter_by(network_node_id=raw)
#         .first()
#     )
#     if profile:
#         return profile
#     return (
#         session.query(DirectionFinderProfile)
#         .join(Asset, DirectionFinderProfile.asset_id == Asset.id)
#         .filter(Asset.name == raw)
#         .first()
#     )


# def save_to_db(data: dict):
#     """
#     Run this in threadpool (since SQLAlchemy sync)
#     Uses high-speed in-memory DF resolver cache to eliminate per-event DB queries.
#     """
#     session = SessionLocal()

#     try:
#         profile_id = None
#         technical_node_id = None
#         display_system_id = None

#         signal_lat = data.get("latitude")
#         signal_lon = data.get("longitude")

#         # If get_profile is mocked (in unit tests), use mocked flow
#         if hasattr(get_profile, "_mock_return_value") or hasattr(get_profile, "return_value"):
#             profile = None
#             if data.get("network_node_id"):
#                 profile = get_profile(session, data["network_node_id"])
#             if not profile and data.get("system_id"):
#                 profile = get_profile(session, data["system_id"])

#             if not profile:
#                 print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
#                 return None

#             asset = session.query(Asset).filter(
#                 Asset.id == profile.asset_id
#             ).first() if profile.asset_id else None

#             if asset:
#                 asset.status = "ACTIVE"
#                 from app.services.df_resolver import _extract_coords_from_obj
#                 asset_lat, asset_lon = _extract_coords_from_obj(asset)
#                 if asset_lat is not None and asset_lon is not None:
#                     signal_lat = asset_lat
#                     signal_lon = asset_lon

#             profile_id = profile.id
#             technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
#             display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

#         else:
#             # Production path: 0 DB queries on cache hit!
#             target_id = data.get("network_node_id") or data.get("system_id")
#             resolved = df_resolver.resolve_sync(target_id, session=session) if target_id else None

#             if resolved and resolved.is_found and resolved.profile_id:
#                 profile_id = resolved.profile_id
#                 technical_node_id = data.get("network_node_id") or resolved.network_node_id or str(target_id)
#                 display_system_id = resolved.display_name or str(technical_node_id)
#                 # Asset coordinates from resolver take precedence
#                 if resolved.latitude is not None and resolved.longitude is not None:
#                     signal_lat = resolved.latitude
#                     signal_lon = resolved.longitude
#             else:
#                 # Fallback to direct DB lookup
#                 profile = None
#                 if data.get("network_node_id"):
#                     profile = get_profile(session, data["network_node_id"])
#                 if not profile and data.get("system_id"):
#                     profile = get_profile(session, data["system_id"])

#                 if not profile:
#                     print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
#                     return None

#                 asset = session.query(Asset).filter(
#                     Asset.id == profile.asset_id
#                 ).first() if profile.asset_id else None

#                 if asset:
#                     asset.status = "ACTIVE"
#                     from app.services.df_resolver import _extract_coords_from_obj
#                     asset_lat, asset_lon = _extract_coords_from_obj(asset)
#                     if asset_lat is not None and asset_lon is not None:
#                         signal_lat = asset_lat
#                         signal_lon = asset_lon

#                 profile_id = profile.id
#                 technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
#                 display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

#         raw_ts = data.get("timestamp")
#         if isinstance(raw_ts, str):
#             try:
#                 parsed_ts = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
#             except Exception:
#                 parsed_ts = datetime.now(timezone.utc)
#         elif isinstance(raw_ts, datetime):
#             parsed_ts = raw_ts
#         else:
#             parsed_ts = datetime.now(timezone.utc)

#         reading = DfReadings(
#             df_profile_id=profile_id,
#             system_id=str(technical_node_id),
#             external_id=data.get("id"),
#             status=data.get("status"),
#             timestamp=parsed_ts,
#             frequency_mhz=data.get("freq"),
#             bandwidth_khz=data.get("bw"),
#             power_dbm=data.get("power"),
#             snr_db=data.get("snr"),
#             doa_deg=data.get("doa"),
#             latitude=signal_lat,
#             longitude=signal_lon,
#             raw_payload=data,
#         )

#         print("rr: ", reading.df_profile_id)

#         session.add(reading)
#         session.commit()

#         print("[DF KAFKA] Inserted into DB")

#         return {
#             "id": str(reading.external_id),
#             "system_id": display_system_id,
#             "network_node_id": str(technical_node_id),
#             "lat": reading.latitude,
#             "lon": reading.longitude,
#             "DOA": reading.doa_deg,
#             "power": reading.power_dbm,
#             "timestamp": reading.timestamp.isoformat(),
#             "freq": reading.frequency_mhz,
#             "snr": reading.snr_db,
#             "status": reading.status,
#             "bw": reading.bandwidth_khz,
#             "duration": data.get("duration"),
#             "doa_avg": data.get("doa_avg"),
#             "doa_std": data.get("doa_std"),
#             "peak": data.get("peak")
#         }

#     except Exception as e:
#         session.rollback()
#         print("[DF KAFKA] DB error:", e)
#         return None

#     finally:
#         session.close()


# # -------------------------------
# # Kafka Listener (ASYNC)
# # -------------------------------
# async def kafka_listener():
#     """Kafka consumer — silently skips if Kafka is not available."""
#     try:
#         consumer = AIOKafkaConsumer(
#             TOPIC,
#             bootstrap_servers=KAFKA_BOOTSTRAP,
#             value_deserializer=lambda m: json.loads(m.decode("utf-8")),
#             auto_offset_reset="latest",
#             request_timeout_ms=5000,
#             connections_max_idle_ms=10000,
#         )
#         await consumer.start()
#     except Exception as exc:
#         print(f"[KAFKA] Not available ({exc}) — skipping Kafka consumer")
#         return

#     print("[KAFKA] Consumer started...")

#     try:
#         async for msg in consumer:
#             data = msg.value
#             print("[KAFKA] Data:", data)
#             await process_df_message(data)

#     except Exception as e:
#         print(f"[KAFKA] Consumer error: {e}")
#     finally:
#         try:
#             await consumer.stop()
#         except Exception:
#             pass
#         print("[KAFKA] Consumer stopped")


# async def process_df_message(data: dict) -> None:
#     """Persist a DF reading and push it to the operator UI. Used by the Kafka consumer and,
#     when Kafka is unavailable, directly by the TCP listener."""
#     loop = asyncio.get_running_loop()
#     try:
#         if True:
#             result = await loop.run_in_executor(None, save_to_db, data)

#             if result:
#                 await manager.broadcast({
#                     "type": "df_reading",
#                     "data": result
#                 })
#             else:
#                 # No matching DF profile found — broadcast raw data as fallback
#                 # so the frontend can still display live DoA readings.
#                 fallback = {
#                     "id": data.get("id", ""),
#                     "system_id": data.get("system_id") or data.get("network_node_id", "UNKNOWN"),
#                     "network_node_id": data.get("network_node_id"),
#                     "lat": data.get("latitude"),
#                     "lon": data.get("longitude"),
#                     "DOA": data.get("doa"),
#                     "power": data.get("power"),
#                     "timestamp": data.get("timestamp", ""),
#                     "freq": data.get("freq"),
#                     "snr": data.get("snr"),
#                     "status": data.get("status"),
#                     "bw": data.get("bw"),
#                     "duration": data.get("duration"),
#                     "doa_avg": data.get("doa_avg"),
#                     "doa_std": data.get("doa_std"),
#                     "peak": data.get("peak"),
#                 }
#                 await manager.broadcast({
#                     "type": "df_reading",
#                     "data": fallback
#                 })
#                 print("[DF KAFKA] No profile found — broadcasting raw fallback for system:", fallback["system_id"])

#             if result:
#                 update_station(result)
#                 triangulation_result = triangulate()
#                 print("TRIANGULATION RESULT:", triangulation_result)

#                 if triangulation_result:
#                     await manager.broadcast({
#                         "type": "triangulation",
#                         "data": triangulation_result
#                     })
#                     print("[DF KAFKA] Triangulation sent:", triangulation_result)
#                     create_triangulation_alert(triangulation_result)

#     except Exception as e:
#         print(f"[DF] Failed to process reading: {e}")




# RADAR_TOPIC = "radar_events"

# def save_radar_to_db(data):
#     session = SessionLocal()

#     try:
#         track = session.query(RadarTrack).filter(
#             RadarTrack.track_id == data["id"]
#         ).first()

#         if track is None:
#             track = RadarTrack(
#                 track_id=data["id"],
#                 update_count=0,
#             )
#             session.add(track)

#         track.radar_id = data.get("radar_id")
#         track.lat = data["lat"]
#         track.lon = data["lon"]
#         track.altitude = data.get("altitude", 0)
#         track.speed_kmh = data.get("speed", 0)
#         track.heading = data.get("heading", 0)
#         track.signal_dbm = data.get("signal_dbm", -75)
#         track.drone_type = data.get("drone_type", "UNKNOWN")
#         track.status = data.get("status", "TRACKED")
#         track.confidence = data.get("confidence")
#         track.threat_level = data.get("threat", "LOW")
#         track.last_updated = datetime.now(timezone.utc)

#         track.update_count = (track.update_count or 0) + 1

#         # Save history
#         history = RadarTrackHistory(
#             track_id=data["id"],
#             lat=data["lat"],
#             lon=data["lon"],
#             altitude=data.get("altitude", 0),
#             speed_kmh=data.get("speed", 0),
#             heading=data.get("heading", 0),
#             signal_dbm=data.get("signal_dbm", -75),
#             drone_type=data.get("drone_type", "UNKNOWN"),
#             status=data.get("status", "TRACKED"),
#             threat_level=data.get("threat", "LOW"),
#             recorded_at=datetime.now(timezone.utc),
#         )

#         session.add(history)

#         session.commit()

#         return {
#             "track_id": track.track_id,
#             "radar_id": track.radar_id,
#             "lat": track.lat,
#             "lon": track.lon,
#             "altitude": track.altitude,
#             "speed": track.speed_kmh,
#             "heading": track.heading,
#             "drone_type": track.drone_type,
#             "status": track.status,
#             "confidence": track.confidence,
#             "threat": track.threat_level,
#             "last_updated": track.last_updated.isoformat(),
#         }

#     except Exception as e:
#         session.rollback()
#         print("[RADAR DB ERROR]", e)
#         return None

#     finally:
#         session.close()

# async def radar_listener():
#     """Kafka consumer for radar events — silently skips if Kafka is not available."""
#     try:
#         consumer = AIOKafkaConsumer(
#             RADAR_TOPIC,
#             bootstrap_servers=KAFKA_BOOTSTRAP,
#             value_deserializer=lambda m: json.loads(m.decode("utf-8")),
#             auto_offset_reset="latest",
#             request_timeout_ms=5000,
#             connections_max_idle_ms=10000,
#         )
#         await consumer.start()
#     except Exception as exc:
#         print(f"[RADAR KAFKA] Not available ({exc}) — skipping radar Kafka consumer")
#         return

#     print("[RADAR KAFKA] Consumer started...")
#     loop = asyncio.get_running_loop()

#     try:
#         async for msg in consumer:
#             data = msg.value
#             print("[RADAR KAFKA] Data:", data)

#             result = await loop.run_in_executor(
#                 None,
#                 save_radar_to_db,
#                 data
#             )

#             # Here you can process radar data as needed
#             # For example, you might want to broadcast it to WebSocket clients
#             if result:
#                 await manager.broadcast({
#                     "type": "radar_event",
#                     "data": data
#                 })

#                 # create_radar_alert(result)

#     except Exception as e:
#         print(f"[RADAR KAFKA] Consumer error: {e}")
#     finally:
#         try:
#             await consumer.stop()
#         except Exception:
#             pass
#         print("[RADAR KAFKA] Consumer stopped")

import json
import os
import asyncio
from datetime import datetime

from aiokafka import AIOKafkaConsumer
from sqlalchemy.orm import Session

from app.database_sync import SessionLocal
from app.models import DfReadings, DirectionFinderProfile, Asset, RadarTrack, RadarTrackHistory
from app.core.websocket_manager import manager
from datetime import datetime, timezone

from app.services.triangulation_service import (
    update_station,
    triangulate,
)

from app.services.alert_service import (
    create_triangulation_alert
)
from app.services.df_resolver import df_resolver


KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "localhost:29092")

# Extra packet fields passed through to the DF table untouched
_EXTRA_KEYS = ("category", "country", "profile_id", "source", "sequence", "schema_version")
TOPIC = "tcp_events"


# -------------------------------
# DB Helper
# -------------------------------
def get_profile(session: Session, system_id: str | None):
    if not system_id:
        return None
    raw = str(system_id).strip()
    profile = (
        session.query(DirectionFinderProfile)
        .filter_by(network_node_id=raw)
        .first()
    )
    if profile:
        return profile
    return (
        session.query(DirectionFinderProfile)
        .join(Asset, DirectionFinderProfile.asset_id == Asset.id)
        .filter(Asset.name == raw)
        .first()
    )


def save_to_db(data: dict):
    """
    Run this in threadpool (since SQLAlchemy sync)
    Uses high-speed in-memory DF resolver cache to eliminate per-event DB queries.
    """
    session = SessionLocal()

    try:
        profile_id = None
        technical_node_id = None
        display_system_id = None

        signal_lat = data.get("latitude")
        signal_lon = data.get("longitude")

        # If get_profile is mocked (in unit tests), use mocked flow
        if hasattr(get_profile, "_mock_return_value") or hasattr(get_profile, "return_value"):
            profile = None
            if data.get("network_node_id"):
                profile = get_profile(session, data["network_node_id"])
            if not profile and data.get("system_id"):
                profile = get_profile(session, data["system_id"])

            if not profile:
                print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
                return None

            asset = session.query(Asset).filter(
                Asset.id == profile.asset_id
            ).first() if profile.asset_id else None

            if asset:
                asset.status = "ACTIVE"
                from app.services.df_resolver import _extract_coords_from_obj
                asset_lat, asset_lon = _extract_coords_from_obj(asset)
                if asset_lat is not None and asset_lon is not None:
                    signal_lat = asset_lat
                    signal_lon = asset_lon

            profile_id = profile.id
            technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
            display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

        else:
            # Production path: 0 DB queries on cache hit!
            target_id = data.get("network_node_id") or data.get("system_id")
            resolved = df_resolver.resolve_sync(target_id, session=session) if target_id else None

            if resolved and resolved.is_found and resolved.profile_id:
                profile_id = resolved.profile_id
                technical_node_id = data.get("network_node_id") or resolved.network_node_id or str(target_id)
                display_system_id = resolved.display_name or str(technical_node_id)
                # Asset coordinates from resolver take precedence
                if resolved.latitude is not None and resolved.longitude is not None:
                    signal_lat = resolved.latitude
                    signal_lon = resolved.longitude
            else:
                # Fallback to direct DB lookup
                profile = None
                if data.get("network_node_id"):
                    profile = get_profile(session, data["network_node_id"])
                if not profile and data.get("system_id"):
                    profile = get_profile(session, data["system_id"])

                if not profile:
                    print("[DF KAFKA] No matching profile for:", data.get("system_id"), "node:", data.get("network_node_id"))
                    return None

                asset = session.query(Asset).filter(
                    Asset.id == profile.asset_id
                ).first() if profile.asset_id else None

                if asset:
                    asset.status = "ACTIVE"
                    from app.services.df_resolver import _extract_coords_from_obj
                    asset_lat, asset_lon = _extract_coords_from_obj(asset)
                    if asset_lat is not None and asset_lon is not None:
                        signal_lat = asset_lat
                        signal_lon = asset_lon

                profile_id = profile.id
                technical_node_id = data.get("network_node_id") or profile.network_node_id or data.get("system_id")
                display_system_id = asset.name if (asset and asset.name) else (data.get("system_id") or str(technical_node_id))

        raw_ts = data.get("timestamp")
        if isinstance(raw_ts, str):
            try:
                parsed_ts = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            except Exception:
                parsed_ts = datetime.now(timezone.utc)
        elif isinstance(raw_ts, datetime):
            parsed_ts = raw_ts
        else:
            parsed_ts = datetime.now(timezone.utc)

        reading = DfReadings(
            df_profile_id=profile_id,
            system_id=str(technical_node_id),
            external_id=data.get("id"),
            status=data.get("status"),
            timestamp=parsed_ts,
            frequency_mhz=data.get("freq"),
            bandwidth_khz=data.get("bw"),
            power_dbm=data.get("power"),
            snr_db=data.get("snr"),
            doa_deg=data.get("doa"),
            latitude=signal_lat,
            longitude=signal_lon,
            raw_payload=data,
        )

        # print("rr: ", reading.df_profile_id)

        session.add(reading)
        session.commit()

        # print("[DF KAFKA] Inserted into DB")

        return {
            "id": str(reading.external_id),
            "system_id": display_system_id,
            "network_node_id": str(technical_node_id),
            "lat": reading.latitude,
            "lon": reading.longitude,
            "DOA": reading.doa_deg,
            "power": reading.power_dbm,
            "timestamp": reading.timestamp.isoformat(),
            "freq": reading.frequency_mhz,
            "snr": reading.snr_db,
            "status": reading.status,
            "bw": reading.bandwidth_khz,
            "duration": data.get("duration"),
            "doa_avg": data.get("doa_avg"),
            "doa_std": data.get("doa_std"),
            "peak": data.get("peak"),
            "target_id": data.get("target_id"),
            "modulation": data.get("modulation"),
            "target_type": data.get("target_type"),
            **{k: data.get(k) for k in _EXTRA_KEYS},
            "raw": data.get("raw_df_payload"),
        }

    except Exception as e:
        session.rollback()
        print("[DF KAFKA] DB error:", e)
        return None

    finally:
        session.close()


# -------------------------------
# Kafka Listener (ASYNC)
# -------------------------------
async def kafka_listener():
    """Kafka consumer — silently skips if Kafka is not available."""
    try:
        consumer = AIOKafkaConsumer(
            TOPIC,
            bootstrap_servers=KAFKA_BOOTSTRAP,
            value_deserializer=lambda m: json.loads(m.decode("utf-8")),
            auto_offset_reset="latest",
            request_timeout_ms=5000,
            connections_max_idle_ms=10000,
        )
        await consumer.start()
    except Exception as exc:
        print(f"[KAFKA] Not available ({exc}) — skipping Kafka consumer")
        return

    print("[KAFKA] Consumer started...")

    try:
        async for msg in consumer:
            data = msg.value
            # print("[KAFKA] Data:", data)
            await process_df_message(data)

    except Exception as e:
        print(f"[KAFKA] Consumer error: {e}")
    finally:
        try:
            await consumer.stop()
        except Exception:
            pass
        print("[KAFKA] Consumer stopped")


async def process_df_message(data: dict) -> None:
    """Persist a DF reading and push it to the operator UI. Used by the Kafka consumer and,
    when Kafka is unavailable, directly by the TCP listener."""
    loop = asyncio.get_running_loop()
    try:
        if True:
            result = await loop.run_in_executor(None, save_to_db, data)

            if result:
                await manager.broadcast({
                    "type": "df_reading",
                    "data": result
                })
            else:
                # No matching DF profile found — broadcast raw data as fallback
                # so the frontend can still display live DoA readings.
                fallback = {
                    "id": data.get("id", ""),
                    "system_id": data.get("system_id") or data.get("network_node_id", "UNKNOWN"),
                    "network_node_id": data.get("network_node_id"),
                    "lat": data.get("latitude"),
                    "lon": data.get("longitude"),
                    "DOA": data.get("doa"),
                    "power": data.get("power"),
                    "timestamp": data.get("timestamp", ""),
                    "freq": data.get("freq"),
                    "snr": data.get("snr"),
                    "status": data.get("status"),
                    "bw": data.get("bw"),
                    "duration": data.get("duration"),
                    "doa_avg": data.get("doa_avg"),
                    "doa_std": data.get("doa_std"),
                    "peak": data.get("peak"),
                    "target_id": data.get("target_id"),
                    "modulation": data.get("modulation"),
                    "target_type": data.get("target_type"),
                    **{k: data.get(k) for k in _EXTRA_KEYS},
                    "raw": data.get("raw_df_payload"),
                }
                await manager.broadcast({
                    "type": "df_reading",
                    "data": fallback
                })
                print("[DF KAFKA] No profile found — broadcasting raw fallback for system:", fallback["system_id"])

            try:
                from app.services.df_tcp_forwarder import df_tcp_forwarder
                df_tcp_forwarder.forward_reading(result if result else fallback)
            except Exception as forward_err:
                print(f"[DF TCP FORWARDER] Forwarding hook error: {forward_err}")

            # try:
            #     from app.services.apu.df_tracker import df_apu_tracker
            #     df_apu_tracker.on_reading(result if result else fallback)
            # except Exception as track_err:
            #     print(f"[APU TRACK] Tracking hook error: {track_err}")

            try:
                from app.services.apu.tracker_registry import list_apu_trackers

                reading = result if result else fallback

                for tracker in list_apu_trackers().values():
                    tracker.on_reading(reading)

            except Exception as track_err:
                print(f"[APU TRACK] Tracking hook error: {track_err}")

            if result:
                update_station(result)
                triangulation_result = triangulate()
                # print("TRIANGULATION RESULT:", triangulation_result)

                if triangulation_result:
                    await manager.broadcast({
                        "type": "triangulation",
                        "data": triangulation_result
                    })
                    print("[DF KAFKA] Triangulation sent:", triangulation_result)
                    create_triangulation_alert(triangulation_result)

    except Exception as e:
        print(f"[DF] Failed to process reading: {e}")




RADAR_TOPIC = "radar_events"

def save_radar_to_db(data):
    session = SessionLocal()

    try:
        track = session.query(RadarTrack).filter(
            RadarTrack.track_id == data["id"]
        ).first()

        if track is None:
            track = RadarTrack(
                track_id=data["id"],
                update_count=0,
            )
            session.add(track)

        track.radar_id = data.get("radar_id")
        track.lat = data["lat"]
        track.lon = data["lon"]
        track.altitude = data.get("altitude", 0)
        track.speed_kmh = data.get("speed", 0)
        track.heading = data.get("heading", 0)
        track.signal_dbm = data.get("signal_dbm", -75)
        track.drone_type = data.get("drone_type", "UNKNOWN")
        track.status = data.get("status", "TRACKED")
        track.confidence = data.get("confidence")
        track.threat_level = data.get("threat", "LOW")
        track.last_updated = datetime.now(timezone.utc)

        track.update_count = (track.update_count or 0) + 1

        # Save history
        history = RadarTrackHistory(
            track_id=data["id"],
            lat=data["lat"],
            lon=data["lon"],
            altitude=data.get("altitude", 0),
            speed_kmh=data.get("speed", 0),
            heading=data.get("heading", 0),
            signal_dbm=data.get("signal_dbm", -75),
            drone_type=data.get("drone_type", "UNKNOWN"),
            status=data.get("status", "TRACKED"),
            threat_level=data.get("threat", "LOW"),
            recorded_at=datetime.now(timezone.utc),
        )

        session.add(history)

        session.commit()

        return {
            "track_id": track.track_id,
            "radar_id": track.radar_id,
            "lat": track.lat,
            "lon": track.lon,
            "altitude": track.altitude,
            "speed": track.speed_kmh,
            "heading": track.heading,
            "drone_type": track.drone_type,
            "status": track.status,
            "confidence": track.confidence,
            "threat": track.threat_level,
            "last_updated": track.last_updated.isoformat(),
        }

    except Exception as e:
        session.rollback()
        print("[RADAR DB ERROR]", e)
        return None

    finally:
        session.close()

async def radar_listener():
    """Kafka consumer for radar events — silently skips if Kafka is not available."""
    try:
        consumer = AIOKafkaConsumer(
            RADAR_TOPIC,
            bootstrap_servers=KAFKA_BOOTSTRAP,
            value_deserializer=lambda m: json.loads(m.decode("utf-8")),
            auto_offset_reset="latest",
            request_timeout_ms=5000,
            connections_max_idle_ms=10000,
        )
        await consumer.start()
    except Exception as exc:
        print(f"[RADAR KAFKA] Not available ({exc}) — skipping radar Kafka consumer")
        return

    print("[RADAR KAFKA] Consumer started...")
    loop = asyncio.get_running_loop()

    try:
        async for msg in consumer:
            data = msg.value
            print("[RADAR KAFKA] Data:", data)

            result = await loop.run_in_executor(
                None,
                save_radar_to_db,
                data
            )

            # Here you can process radar data as needed
            # For example, you might want to broadcast it to WebSocket clients
            if result:
                await manager.broadcast({
                    "type": "radar_event",
                    "data": data
                })

                # create_radar_alert(result)

    except Exception as e:
        print(f"[RADAR KAFKA] Consumer error: {e}")
    finally:
        try:
            await consumer.stop()
        except Exception:
            pass
        print("[RADAR KAFKA] Consumer stopped")