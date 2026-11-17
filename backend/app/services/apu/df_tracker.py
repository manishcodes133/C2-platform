"""Steers the APU to the live DOA of one selected DF target.

The DF pipeline calls `on_reading()` for every reading; while tracking is on, readings
whose target_id matches the tracked target turn the APU to that DOA. Small changes are
ignored (deadband) and readings that arrive while the APU is still moving are skipped -
the next reading retries with the latest bearing.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from typing import Any

import os

from app.utils.bearing import calculate_apu_doa, distance_m

from .controller import APURefusal
from .dual_axis_controller import DualAxisAPURefusal
from .dual_axis_manager import get_dual_axis_apu_manager
from .manager import get_apu_manager

logger = logging.getLogger(__name__)

DEADBAND_DEG = 1.0
# Dual-axis: the APU counts as "on target" when its azimuth is within this of the
# commanded bearing and it is not moving. HPM fire interlocks use this.
ON_TARGET_TOL_DEG = 2.0
# A reading older than this no longer counts as a live target (interlock drops).
READING_STALE_S = 10.0
# Dual-axis tracking holds this elevation unless the operator sets another one.
DEFAULT_TRACK_ELEVATION_DEG = 30.0
# Elevation is re-commanded when it differs from the target by more than this.
ELEVATION_TOL_DEG = 0.5


def default_elevation_deg() -> float:
    """Elevation held while tracking (APU_TRACK_DEFAULT_ELEVATION_DEG, default 30)."""
    try:
        value = float(os.getenv("APU_TRACK_DEFAULT_ELEVATION_DEG", DEFAULT_TRACK_ELEVATION_DEG))
        return value if -90.0 <= value <= 90.0 else DEFAULT_TRACK_ELEVATION_DEG
    except ValueError:
        return DEFAULT_TRACK_ELEVATION_DEG


def configured_default_range_m() -> float | None:
    """Optional last-resort range in metres (APU_DF_DEFAULT_RANGE_M); None when not set.

    There is no built-in default. The normal fallback is the DF asset's own circle range.
    """
    raw = os.getenv("APU_DF_DEFAULT_RANGE_M", "").strip()
    try:
        value = float(raw) if raw else None
    except ValueError:
        return None
    return value if value is not None and value > 0 else None


def _as_float(value: Any) -> float | None:
    try:
        out = float(value)
        return out if out == out else None  # drop NaN
    except (TypeError, ValueError):
        return None


def extract_reading_geometry(reading: dict[str, Any]) -> dict[str, Any]:
    """Pull range and DF-station position out of a DF reading.

    The Intelli RF feed keeps them in the raw packet (`range_km`, `station_lat`,
    `station_lon`); the pipeline stores that packet as `raw_df_payload` / `raw`.
    """
    raw: dict[str, Any] = {}
    for key in ("raw_df_payload", "raw"):
        candidate = reading.get(key)
        if isinstance(candidate, dict):
            raw = candidate
            break

    def pick(*names: str) -> Any:
        for source in (reading, raw):
            for name in names:
                if source.get(name) is not None:
                    return source[name]
        return None

    range_m = None
    km = _as_float(pick("range_km", "distance_km"))
    if km is not None and km > 0:
        range_m = km * 1000.0
    else:
        m = _as_float(pick("range_m", "distance_m"))
        if m is not None and m > 0:
            range_m = m

    return {
        "range_m": range_m,
        "station_lat": _as_float(raw.get("station_lat")),
        "station_lon": _as_float(raw.get("station_lon")),
    }


def _to_apu_angle(doa: float) -> float:
    """Map a 0..360° bearing into the APU's -180..+180° range."""
    angle = float(doa) % 360.0
    return angle - 360.0 if angle > 180.0 else angle


# class DFApuTracker:
#     def __init__(self, apu_id: str) -> None:
#         self.apu_id = str(apu_id).strip()

#         self._lock = threading.Lock()
#         self._steering = False
#         self.enabled = False
#         self.target_id: str | None = None
#         self.system_id: str | None = None
#         self.last_doa: float | None = None
#         self.last_command: float | None = None
#         self.last_command_at: float | None = None
#         self.last_error: str | None = None
#         self.moves = 0


#     def start(self, target_id: str, system_id: str | None = None, doa: float | None = None) -> dict[str, Any]:
#         with self._lock:
#             self.enabled = True
#             self.target_id = str(target_id).strip()
#             self.system_id = str(system_id).strip() if system_id else None
#             self.last_command = None
#             self.last_error = None
#             self.moves = 0
#         logger.info("[APU TRACK] Tracking target_id=%s (system=%s)", self.target_id, self.system_id)
#         if doa is not None:
#             self.steer(doa)
#         return self.status()

#     def stop(self) -> dict[str, Any]:
#         with self._lock:
#             self.enabled = False
#         logger.info("[APU TRACK] Tracking stopped (target_id=%s)", self.target_id)
#         return self.status()

#     def status(self) -> dict[str, Any]:
#         return {
#             "enabled": self.enabled,
#             "target_id": self.target_id,
#             "system_id": self.system_id,
#             "last_doa": self.last_doa,
#             "last_command": self.last_command,
#             "last_command_at": self.last_command_at,
#             "last_error": self.last_error,
#             "moves": self.moves,
#         }

#     def on_reading(self, reading: dict[str, Any]) -> None:
#         """Called from the DF pipeline (inside the event loop) for every reading."""
#         if not self.enabled or reading.get("target_id") is None:
#             return
#         if str(reading.get("target_id")).strip() != self.target_id:
#             return
#         if self.system_id:
#             sys_id = str(reading.get("system_id") or reading.get("network_node_id") or "").strip()
#             if sys_id and sys_id != self.system_id:
#                 return
#         doa = next((reading.get(k) for k in ("doa", "DOA") if reading.get(k) is not None), None)
#         if doa is None:
#             return
#         try:
#             asyncio.get_running_loop().create_task(asyncio.to_thread(self.steer, float(doa)))
#         except RuntimeError:
#             self.steer(float(doa))

#     # def steer(self, doa: float) -> bool:
#     #     """Turn the APU to `doa`. Returns True when a move was commanded."""
#     #     with self._lock:
#     #         if self._steering:
#     #             return False
#     #         self._steering = True
#     #     try:
#     #         self.last_doa = float(doa)
#     #         angle = _to_apu_angle(doa)
#     #         if self.last_command is not None and abs(angle - self.last_command) < DEADBAND_DEG:
#     #             return False
#     #         controller = get_apu_manager().active
#     #         try:
#     #             controller.goto(angle)
#     #         except APURefusal as exc:
#     #             if exc.code == "out_of_range" and exc.details.get("equivalent") is not None:
#     #                 angle = float(exc.details["equivalent"])
#     #                 controller.goto(angle)
#     #             else:
#     #                 raise
#     #         self.last_command = angle
#     #         self.last_command_at = time.time()
#     #         self.last_error = None
#     #         self.moves += 1
#     #         logger.info("[APU TRACK] target_id=%s DOA=%.1f° -> APU %.1f°", self.target_id, doa, angle)
#     #         return True
#     #     except APURefusal as exc:
#     #         # "busy" just means the previous move is still running; the next reading retries.
#     #         if exc.code != "busy":
#     #             self.last_error = exc.message
#     #             logger.warning("[APU TRACK] APU refused DOA %.1f°: %s", doa, exc.message)
#     #         return False
#     #     except Exception as exc:
#     #         self.last_error = str(exc)
#     #         logger.exception("[APU TRACK] Failed steering APU to DOA %.1f°", doa)
#     #         return False
#     #     finally:
#     #         with self._lock:
#     #             self._steering = False

#     def steer(self, doa: float) -> bool:
#         """Steer only the controller assigned to this APU ID."""
#         with self._lock:
#             if self._steering:
#                 return False
#             self._steering = True

#         try:
#             self.last_doa = float(doa)
#             angle = _to_apu_angle(doa)

#             if (
#                 self.last_command is not None
#                 and abs(angle - self.last_command) < DEADBAND_DEG
#             ):
#                 return False

#             manager = get_apu_manager()

#             # Resolve the controller for this specific APU.
#             controller = manager.get_controller_for_apu(self.apu_id)

#             try:
#                 controller.goto(angle)

#             except APURefusal as exc:
#                 if (
#                     exc.code == "out_of_range"
#                     and exc.details.get("equivalent") is not None
#                 ):
#                     angle = float(exc.details["equivalent"])
#                     controller.goto(angle)
#                 else:
#                     raise

#             self.last_command = angle
#             self.last_command_at = time.time()
#             self.last_error = None
#             self.moves += 1

#             logger.info(
#                 "[APU TRACK] apu_id=%s target_id=%s DOA=%.1f° -> APU %.1f°",
#                 self.apu_id,
#                 self.target_id,
#                 doa,
#                 angle,
#             )
#             return True

#         except APURefusal as exc:
#             if exc.code != "busy":
#                 self.last_error = exc.message
#                 logger.warning(
#                     "[APU TRACK] apu_id=%s refused DOA %.1f°: %s",
#                     self.apu_id,
#                     doa,
#                     exc.message,
#                 )
#             return False

#         except Exception as exc:
#             self.last_error = str(exc)
#             logger.exception(
#                 "[APU TRACK] Failed steering apu_id=%s to DOA %.1f°",
#                 self.apu_id,
#                 doa,
#             )
#             return False

#         finally:
#             with self._lock:
#                 self._steering = False


# # df_apu_tracker = DFApuTracker()




class DFApuTracker:
    def __init__(self, apu_id: str) -> None:
        self.apu_id = str(apu_id).strip()
        self._lock = threading.Lock()
        self._steering = False
        self.enabled = False
        self.target_id: str | None = None
        self.system_id: str | None = None
        self.last_doa: float | None = None
        self.last_command: float | None = None
        self.last_command_at: float | None = None
        self.last_error: str | None = None
        self.moves = 0
        self._use_live_doa = True

        # Dual-axis (azimuth + elevation) continuous follow.
        # mode "single": one-shot slew, as before. mode "dual": every live reading is
        # converted to an APU-relative bearing using the DF/APU geometry below.
        self.mode = "single"
        self._geometry: dict[str, Any] | None = None
        self.el_target: float | None = None  # elevation is operator-set, never computed
        self.range_m: float | None = None
        # "reading" | "operator" | "circle_range" (DF asset) | "configured" (env)
        self.range_source: str | None = None
        self.last_reading_at: float | None = None

    # def start(
    #     self,
    #     target_id: str,
    #     system_id: str | None = None,
    #     doa: float | None = None,
    # ) -> dict[str, Any]:
    #     with self._lock:
    #         self.enabled = True
    #         self.target_id = str(target_id).strip()
    #         self.system_id = str(system_id).strip() if system_id else None
    #         self.last_command = None
    #         self.last_error = None
    #         self.moves = 0

    #     logger.info(
    #         "[APU TRACK] apu_id=%s target_id=%s system=%s",
    #         self.apu_id,
    #         self.target_id,
    #         self.system_id,
    #     )

    #     if doa is not None:
    #         self.steer(float(doa))

    #     return self.status()

    
    def start(
        self,
        target_id: str,
        system_id: str | None = None,
        doa: float | None = None,
        *,
        mode: str = "single",
        geometry: dict[str, Any] | None = None,
        el_target: float | None = None,
        range_m: float | None = None,
        range_source: str | None = None,
    ) -> dict[str, Any]:
        """Start tracking.

        mode="dual" needs `geometry` ({df_lat, df_lon, apu_lat, apu_lon,
        df_offset_deg}) and follows the target continuously; `doa` is then the first
        APU-relative bearing, already computed by the caller.
        """
        if mode not in ("single", "dual"):
            raise ValueError("mode must be 'single' or 'dual'")
        if mode == "dual" and not geometry:
            raise ValueError("dual-axis tracking needs DF/APU geometry")

        with self._lock:
            self.enabled = True
            self.target_id = str(target_id).strip()
            self.system_id = str(system_id).strip() if system_id else None
            self.last_command = None
            self.last_error = None
            self.moves = 0
            self.mode = mode
            self._geometry = dict(geometry) if geometry else None
            # Dual-axis: hold 30 deg (or the configured default) unless the operator chose one.
            self.el_target = el_target if el_target is not None or mode != "dual" else default_elevation_deg()
            self.range_m = range_m
            self.range_source = range_source
            self.last_reading_at = time.monotonic()

            if mode == "dual":
                # Continuous follow: live readings are converted with the geometry.
                self._use_live_doa = True
            else:
                # If a calculated APU bearing is supplied, do not overwrite
                # it with the original DF DOA from incoming readings.
                self._use_live_doa = doa is None

        logger.info(
            "[APU TRACK] apu_id=%s target_id=%s system=%s "
            "initial_apu_doa=%s live_doa=%s",
            self.apu_id,
            self.target_id,
            self.system_id,
            doa,
            self._use_live_doa,
        )

        if doa is not None:
            self.steer(float(doa))

        return self.status()


    def stop(self) -> dict[str, Any]:
        with self._lock:
            self.enabled = False

        logger.info("[APU TRACK] Stopped apu_id=%s", self.apu_id)
        return self.status()

    def on_target(self) -> bool:
        """Dual-axis only: tracking is live, fresh and the APU is pointing at the bearing.

        Fail-safe: any doubt (no reading lately, APU moving or unreachable, elevation
        off) returns False. HPM fire interlocks depend on this.
        """
        with self._lock:
            if not (self.enabled and self.mode == "dual"):
                return False
            command, el_target = self.last_command, self.el_target
            seen = self.last_reading_at
            error = self.last_error
        if command is None or error or seen is None or time.monotonic() - seen > READING_STALE_S:
            return False
        try:
            ctrl = get_dual_axis_apu_manager().active
            if not ctrl.az_available or ctrl.is_busy():
                return False
            if abs(ctrl.get_az_position() - command) > ON_TARGET_TOL_DEG:
                return False
            if el_target is not None and abs(ctrl.get_el_position() - el_target) > ON_TARGET_TOL_DEG:
                return False
        except Exception:
            return False
        return True

    def status(self) -> dict[str, Any]:
        with self._lock:
            snapshot = {
                "apu_id": self.apu_id,
                "enabled": self.enabled,
                "target_id": self.target_id,
                "system_id": self.system_id,
                "last_doa": self.last_doa,
                "last_command": self.last_command,
                "last_command_at": self.last_command_at,
                "last_error": self.last_error,
                "moves": self.moves,
                "mode": self.mode,
                "el_target": self.el_target,
                "range_m": self.range_m,
                "range_source": self.range_source,
                "reading_age_s": (
                    round(time.monotonic() - self.last_reading_at, 1)
                    if self.last_reading_at is not None
                    else None
                ),
            }
            geometry = self._geometry
        baseline = None
        if geometry:
            baseline = round(
                distance_m(geometry["df_lat"], geometry["df_lon"], geometry["apu_lat"], geometry["apu_lon"]),
                1,
            )
        snapshot["baseline_m"] = baseline
        snapshot["on_target"] = self.on_target() if snapshot["mode"] == "dual" else None
        return snapshot

    # def on_reading(self, reading: dict[str, Any]) -> None:
    #     with self._lock:
    #         if not self.enabled:
    #             return
    #         target_id = self.target_id
    #         system_id = self.system_id

    #     if reading.get("target_id") is None:
    #         return

    #     if str(reading["target_id"]).strip() != target_id:
    #         return

    #     if system_id:
    #         incoming_system = str(
    #             reading.get("system_id")
    #             or reading.get("network_node_id")
    #             or ""
    #         ).strip()

    #         if incoming_system != system_id:
    #             return

    #     doa = next(
    #         (
    #             reading[key]
    #             for key in ("doa", "DOA")
    #             if reading.get(key) is not None
    #         ),
    #         None,
    #     )

    #     if doa is None:
    #         return

    #     try:
    #         loop = asyncio.get_running_loop()
    #         loop.create_task(asyncio.to_thread(self.steer, float(doa)))
    #     except RuntimeError:
    #         self.steer(float(doa))


    
    def on_reading(self, reading: dict[str, Any]) -> None:
        with self._lock:
            if not self.enabled:
                return

            # Ignore live DF bearings when tracking from the
            # calculated APU-relative bearing.
            if not self._use_live_doa:
                return

            target_id = self.target_id
            system_id = self.system_id
            mode = self.mode
            geometry = self._geometry

        if reading.get("target_id") is None:
            return

        if str(reading["target_id"]).strip() != target_id:
            return

        if system_id:
            # A DF goes by two names: its asset name ("DF2") and its network node id
            # ("DF-002"). Readings carry either or both, so accept a match on any.
            incoming_systems = {
                str(reading.get(key)).strip()
                for key in ("system_id", "network_node_id", "station_id")
                if reading.get(key) is not None
            }

            if system_id not in incoming_systems:
                return

        doa = next(
            (
                reading[key]
                for key in ("doa", "DOA")
                if reading.get(key) is not None
            ),
            None,
        )

        if doa is None:
            return

        doa = float(doa)
        if mode == "dual" and geometry:
            bearing = self._apu_bearing(doa, reading, geometry)
            if bearing is None:
                return  # no range to aim with: reported in last_error, APU stays where it is
            doa = bearing

        try:
            loop = asyncio.get_running_loop()
            loop.create_task(
                asyncio.to_thread(self.steer, doa)
            )
        except RuntimeError:
            self.steer(doa)

    def _apu_bearing(self, df_doa: float, reading: dict[str, Any], geometry: dict[str, Any]) -> float | None:
        """DF bearing -> bearing the APU must point at, from the live DF/APU geometry.

        Range: the reading's own, else the fallback chosen when tracking started (the
        operator's, or the DF asset's circle range). Returns None when there is none.
        """
        info = extract_reading_geometry(reading)

        range_m = info["range_m"]
        source = "reading"
        if range_m is None:
            range_m = geometry.get("default_range_m")
            source = geometry.get("default_range_source") or "configured"
        if range_m is None:
            with self._lock:
                self.last_error = (
                    "No target range: the reading has none and neither the DF asset's "
                    "Circle Range nor APU_DF_DEFAULT_RANGE_M is set"
                )
            return None

        # The packet's own station position is consistent with the bearing/range it
        # reports; fall back to the DF asset position when it is absent.
        if info["station_lat"] is not None and info["station_lon"] is not None:
            df_lat, df_lon = info["station_lat"], info["station_lon"]
        else:
            df_lat, df_lon = geometry["df_lat"], geometry["df_lon"]

        bearing = calculate_apu_doa(
            df_lat=df_lat,
            df_lon=df_lon,
            apu_lat=geometry["apu_lat"],
            apu_lon=geometry["apu_lon"],
            df_doa=df_doa + float(geometry.get("df_offset_deg") or 0.0),
            range_m=range_m,
        )
        with self._lock:
            self.range_m, self.range_source = range_m, source
            self.last_reading_at = time.monotonic()
        return bearing


    def steer(self, doa: float) -> bool:
        with self._lock:
            if not self.enabled or self._steering:
                return False

            self._steering = True

        try:
            angle = _to_apu_angle(doa)

            with self._lock:
                self.last_doa = float(doa)
                previous_angle = self.last_command

            with self._lock:
                mode, el_target = self.mode, self.el_target

            if (
                previous_angle is not None
                and abs(angle - previous_angle) < DEADBAND_DEG
            ):
                # Azimuth is already right; elevation may still need to move (e.g. the
                # operator just changed it).
                if mode == "dual":
                    self._sync_elevation()
                return False

            if mode == "dual":
                self._steer_dual(angle, el_target)
            else:
                manager = get_apu_manager()
                controller = manager.get_controller_for_apu(self.apu_id)

                try:
                    controller.goto(angle)
                except APURefusal as exc:
                    equivalent = exc.details.get("equivalent")

                    if exc.code == "out_of_range" and equivalent is not None:
                        angle = float(equivalent)
                        controller.goto(angle)
                    else:
                        raise

            with self._lock:
                self.last_command = angle
                self.last_command_at = time.time()
                self.last_error = None
                self.moves += 1

            logger.info(
                "[APU TRACK] apu_id=%s target_id=%s DOA=%.1f -> angle=%.1f",
                self.apu_id,
                self.target_id,
                doa,
                angle,
            )
            return True

        except (APURefusal, DualAxisAPURefusal) as exc:
            if exc.code != "busy":
                with self._lock:
                    self.last_error = exc.message

                logger.warning(
                    "[APU TRACK] apu_id=%s refused DOA %.1f: %s",
                    self.apu_id,
                    doa,
                    exc.message,
                )
            return False

        except Exception as exc:
            with self._lock:
                self.last_error = str(exc)

            logger.exception(
                "[APU TRACK] Failed apu_id=%s DOA=%.1f",
                self.apu_id,
                doa,
            )
            return False

        finally:
            with self._lock:
                self._steering = False

    def _steer_dual(self, angle: float, el_target: float | None) -> None:
        """Point the dual-axis APU's azimuth (and elevation, if the operator set one)."""
        ctrl = get_dual_axis_apu_manager().active
        if not ctrl.az_available:
            raise DualAxisAPURefusal("not_connected", "Dual-axis APU azimuth drive is not connected")
        if ctrl.is_busy():
            # Previous move still running: the next reading retries with the newest bearing.
            raise DualAxisAPURefusal("busy", "Dual-axis APU is still moving")
        err = ctrl.check_targets(angle, el_target)
        if err:
            raise DualAxisAPURefusal("out_of_range", err)
        ctrl.go_to(angle, el_target)

    def _sync_elevation(self) -> None:
        """Move elevation to the target when it is off and the APU is idle (azimuth untouched)."""
        with self._lock:
            el_target = self.el_target
        if el_target is None:
            return
        ctrl = get_dual_axis_apu_manager().active
        if not ctrl.el_available or ctrl.is_busy():
            return  # not connected, or still moving: the next reading retries
        if abs(ctrl.get_el_position() - el_target) <= ELEVATION_TOL_DEG:
            return
        err = ctrl.check_targets(None, el_target)
        if err:
            raise DualAxisAPURefusal("out_of_range", err)
        ctrl.go_to(None, el_target)

    def set_elevation(self, el: float) -> dict[str, Any]:
        """Operator sets the elevation to hold while tracking (dual-axis); applied at once."""
        el = float(el)
        with self._lock:
            if not (self.enabled and self.mode == "dual"):
                raise ValueError("Elevation can only be set while a dual-axis APU is tracking")
        err = get_dual_axis_apu_manager().active.check_targets(None, el)
        if err:
            raise DualAxisAPURefusal("out_of_range", err)
        with self._lock:
            self.el_target = el
            self.last_error = None
        try:
            self._sync_elevation()
        except DualAxisAPURefusal as exc:
            if exc.code != "busy":
                with self._lock:
                    self.last_error = exc.message
        return self.status()
