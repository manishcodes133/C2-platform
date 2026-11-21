"""HPM fire control: arm / fire / stop and the APU interlock."""

import unittest
from unittest import mock

from app.services.hpm import HPMError, HPMRefusal, HPMService, apu_interlock
from app.services.hpm import manager as hpm_manager


class FakeController:
    def __init__(self):
        self.connected = True
        self.last_error = None
        self.writes = []
        self.fail_reads = False
        self.fail_writes = False
        self.status = {
            "state": "READY", "alarm": False, "alarm_code": 0, "mw_ready": True,
            "enable": False, "hibernate": False, "reference_pct": 0.0,
            "monitor_type": 1, "monitors": {}, "filament_hours": 0,
            "power_on_hours": 0, "sw_release": 3.46, "machine_type": 169,
        }

    def connect(self):
        return True

    def disconnect(self):
        self.connected = False

    def set_process_timeout(self, ms):
        self.writes.append(("timeout", ms))

    def read_status(self):
        if self.fail_reads:
            raise HPMError("comm_error", "link down")
        return dict(self.status)

    def write_reference_pct(self, pct):
        if self.fail_writes:
            raise HPMError("comm_error", "link down")
        self.writes.append(("ref", pct))

    def write_control(self, enable, hibernate, monitor_type=1):
        if self.fail_writes:
            raise HPMError("comm_error", "link down")
        self.writes.append(("ctl", enable, hibernate))


class Clock:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


class Interlock:
    def __init__(self):
        self.ok, self.reasons = True, []

    def __call__(self, apu_id):
        return self.ok, list(self.reasons)


def make(max_burst_s=30.0):
    ctrl, clock, lock = FakeController(), Clock(), Interlock()
    svc = HPMService("hpm-1", "HPM A", "apu-1", ctrl, interlock=lock, clock=clock, max_burst_s=max_burst_s)
    return svc, ctrl, clock, lock


class TestFire(unittest.TestCase):
    def test_must_arm_before_firing(self):
        svc, *_ = make()
        with self.assertRaises(HPMRefusal) as cm:
            svc.fire(50)
        self.assertEqual(cm.exception.code, "not_armed")

    def test_armed_ready_interlocked_fires_with_reference_before_enable(self):
        svc, ctrl, *_ = make()
        svc.arm()
        ctrl.writes.clear()
        svc.fire(60)
        self.assertEqual(ctrl.writes, [("ref", 60), ("ctl", True, False)])
        st = svc.status()
        self.assertEqual((st["intent"], st["power_pct"]), ("FIRING", 60))

    def test_refused_when_interlock_open_and_nothing_is_written(self):
        svc, ctrl, _, lock = make()
        svc.arm()
        lock.ok, lock.reasons = False, ["APU is not on target"]
        ctrl.writes.clear()
        with self.assertRaises(HPMRefusal) as cm:
            svc.fire(50)
        self.assertEqual(cm.exception.code, "interlock")
        self.assertIn("not on target", cm.exception.message)
        self.assertEqual(ctrl.writes, [])
        self.assertEqual(svc.status()["intent"], "ARMED")

    def test_refused_when_not_ready_or_in_alarm(self):
        svc, ctrl, *_ = make()
        svc.arm()
        ctrl.status.update(state="PREHEATING", mw_ready=False)
        with self.assertRaises(HPMRefusal) as cm:
            svc.fire(50)
        self.assertEqual(cm.exception.code, "not_ready")
        ctrl.status.update(state="READY", mw_ready=True, alarm=True, alarm_code=3)
        with self.assertRaises(HPMRefusal) as cm:
            svc.fire(50)
        self.assertEqual(cm.exception.code, "alarm")

    def test_power_range_and_double_fire(self):
        svc, *_ = make()
        svc.arm()
        for bad in (0, 9, 101):
            with self.assertRaises(HPMRefusal) as cm:
                svc.fire(bad)
            self.assertEqual(cm.exception.code, "bad_power")
        svc.fire(50)
        with self.assertRaises(HPMRefusal) as cm:
            svc.fire(50)
        self.assertEqual(cm.exception.code, "already_firing")

    def test_disconnected_refuses_everything(self):
        svc, ctrl, *_ = make()
        ctrl.connected = False
        for call in (svc.arm, svc.disarm, lambda: svc.fire(50)):
            with self.assertRaises(HPMRefusal) as cm:
                call()
            self.assertEqual(cm.exception.code, "not_connected")


class TestSafetyLoop(unittest.TestCase):
    def firing(self, **kwargs):
        svc, ctrl, clock, lock = make(**kwargs)
        svc.arm()
        svc.fire(50)
        ctrl.writes.clear()
        return svc, ctrl, clock, lock

    def test_healthy_firing_keeps_going(self):
        svc, ctrl, *_ = self.firing()
        svc.tick()
        self.assertEqual(svc.status()["intent"], "FIRING")
        self.assertEqual(ctrl.writes, [])

    def test_losing_the_interlock_stops_emission(self):
        svc, ctrl, _, lock = self.firing()
        lock.ok, lock.reasons = False, ["APU is not on target"]
        svc.tick()
        st = svc.status()
        self.assertEqual((st["intent"], st["power_pct"]), ("ARMED", 0))
        self.assertEqual(ctrl.writes, [("ref", 0), ("ctl", False, False)])
        self.assertIn("Interlock lost", st["last_event"])

    def test_alarm_stops_emission(self):
        svc, ctrl, *_ = self.firing()
        ctrl.status.update(alarm=True, alarm_code=3)
        svc.tick()
        self.assertEqual(svc.status()["intent"], "ARMED")
        self.assertIn("alarm 3", svc.status()["last_event"])

    def test_burst_limit_stops_emission(self):
        svc, ctrl, clock, _ = self.firing(max_burst_s=10)
        clock.t += 9.9
        svc.tick()
        self.assertEqual(svc.status()["intent"], "FIRING")
        clock.t += 0.2
        svc.tick()
        self.assertEqual(svc.status()["intent"], "ARMED")
        self.assertIn("Burst limit", svc.status()["last_event"])

    def test_lost_link_while_firing_drops_to_safe(self):
        svc, ctrl, *_ = self.firing()
        ctrl.fail_reads = True
        svc.tick()
        st = svc.status()
        self.assertEqual(st["intent"], "SAFE")
        self.assertIn("Link lost", st["last_event"])

    def test_stop_never_raises_even_if_the_link_is_down(self):
        svc, ctrl, *_ = self.firing()
        ctrl.fail_writes = True
        svc.stop()  # must not raise
        self.assertEqual(svc.status()["intent"], "SAFE")

    def test_disarm_makes_the_unit_safe(self):
        svc, ctrl, *_ = self.firing()
        svc.disarm()
        self.assertEqual(ctrl.writes[-2:], [("ref", 0), ("ctl", False, True)])
        self.assertEqual(svc.status()["intent"], "SAFE")

    def test_shutdown_while_firing_makes_the_unit_safe(self):
        svc, ctrl, *_ = self.firing()
        svc.shutdown()
        self.assertIn(("ctl", False, True), ctrl.writes)
        self.assertFalse(ctrl.connected)
        self.assertEqual(svc.status()["intent"], "SAFE")


class TestApuInterlock(unittest.TestCase):
    def check(self, **status):
        base = {"enabled": True, "mode": "dual", "on_target": True}
        base.update(status)
        tracker = mock.Mock()
        tracker.status.return_value = base
        with mock.patch("app.services.apu.tracker_registry.get_apu_tracker", return_value=tracker):
            return apu_interlock("apu-1")

    def test_closed_only_when_tracking_dual_and_on_target(self):
        self.assertEqual(self.check(), (True, []))
        ok, reasons = self.check(enabled=False)
        self.assertFalse(ok)
        self.assertIn("not tracking", reasons[0])
        ok, reasons = self.check(mode="single")
        self.assertFalse(ok)
        ok, reasons = self.check(on_target=False)
        self.assertFalse(ok)
        self.assertIn("not on target", reasons[0])

    def test_open_when_hpm_has_no_apu(self):
        ok, reasons = apu_interlock(None)
        self.assertFalse(ok)
        self.assertIn("not linked", reasons[0])


class TestRegistry(unittest.TestCase):
    def test_replacing_a_service_shuts_the_old_one_down(self):
        a, ctrl_a, *_ = make()
        b, *_ = make()
        hpm_manager.register_hpm_service(a)
        self.addCleanup(hpm_manager.shutdown_all_hpm)
        hpm_manager.register_hpm_service(b)
        self.assertFalse(ctrl_a.connected)
        self.assertIs(hpm_manager.get_hpm_service("hpm-1"), b)


if __name__ == "__main__":
    unittest.main()
