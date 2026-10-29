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

from .controller import APURefusal
from .manager import get_apu_manager

logger = logging.getLogger(__name__)

DEADBAND_DEG = 1.0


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
    ) -> dict[str, Any]:
        with self._lock:
            self.enabled = True
            self.target_id = str(target_id).strip()
            self.system_id = str(system_id).strip() if system_id else None
            self.last_command = None
            self.last_error = None
            self.moves = 0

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

    def status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "apu_id": self.apu_id,
                "enabled": self.enabled,
                "target_id": self.target_id,
                "system_id": self.system_id,
                "last_doa": self.last_doa,
                "last_command": self.last_command,
                "last_command_at": self.last_command_at,
                "last_error": self.last_error,
                "moves": self.moves,
            }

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

        if reading.get("target_id") is None:
            return

        if str(reading["target_id"]).strip() != target_id:
            return

        if system_id:
            incoming_system = str(
                reading.get("system_id")
                or reading.get("network_node_id")
                or ""
            ).strip()

            if incoming_system != system_id:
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

        try:
            loop = asyncio.get_running_loop()
            loop.create_task(
                asyncio.to_thread(self.steer, float(doa))
            )
        except RuntimeError:
            self.steer(float(doa))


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

            if (
                previous_angle is not None
                and abs(angle - previous_angle) < DEADBAND_DEG
            ):
                return False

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

        except APURefusal as exc:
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
