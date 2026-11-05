"""Unit tests for Dual-Axis APU Positioner Controller and Manager."""

import unittest
from app.services.apu.dual_axis_config import DualAxisAPUConfig
from app.services.apu.dual_axis_controller import (
    DualAxisAPUController,
    DualAxisAPURefusal,
    parse_network_port,
)
from app.services.apu.dual_axis_manager import DualAxisAPUManager


class TestDualAxisAPU(unittest.TestCase):

    def setUp(self):
        self.cfg = DualAxisAPUConfig(
            CONFIG_FILE="test_dual_apu_configs.json",
            PORT_MEMORY_FILE="test_dual_apu_port_memory.json",
        )
        self.controller = DualAxisAPUController(cfg=self.cfg)
        self.manager = DualAxisAPUManager(cfg=self.cfg)

    def tearDown(self):
        self.controller.shutdown()
        self.manager.shutdown()
        import os
        for f in ("test_dual_apu_configs.json", "test_dual_apu_port_memory.json"):
            if os.path.exists(f):
                try:
                    os.remove(f)
                except Exception:
                    pass

    def test_network_port_parsing(self):
        self.assertEqual(parse_network_port("192.168.0.105:5020"), ("192.168.0.105", 5020))
        self.assertEqual(parse_network_port("tcp://10.0.0.1:5021"), ("10.0.0.1", 5021))
        self.assertIsNone(parse_network_port("COM4"))
        self.assertIsNone(parse_network_port(""))
        self.assertIsNone(parse_network_port(None))

    def test_speed_validation(self):
        # Valid speeds
        self.assertIsNone(self.controller.check_speeds(az=500, el=200))
        self.assertIsNone(self.controller.check_speeds(az=1000, el=300))

        # Invalid speeds (above max)
        err_az = self.controller.check_speeds(az=1001)
        self.assertIn("1000 RPM", err_az)
        err_el = self.controller.check_speeds(el=301)
        self.assertIn("300 RPM", err_el)

        # Invalid format
        err_non_num = self.controller.check_speeds(az="fast")
        self.assertIn("must be a number", err_non_num)

    def test_table_speed_validation(self):
        # Table mode limits: 1500 for Az, 500 for El
        self.assertIsNone(self.controller.check_table_speeds(az=1500, el=500))
        err_az = self.controller.check_table_speeds(az=1501)
        self.assertIn("1500 RPM", err_az)
        err_el = self.controller.check_table_speeds(el=501)
        self.assertIn("500 RPM", err_el)

    def test_target_validation(self):
        # Valid targets
        self.assertIsNone(self.controller.check_targets(az=0, el=0))
        self.assertIsNone(self.controller.check_targets(az=-170, el=90))
        self.assertIsNone(self.controller.check_targets(az=170, el=-90))

        # Out of bounds
        self.assertIn("Azimuth target must be between", self.controller.check_targets(az=171))
        self.assertIn("Azimuth target must be between", self.controller.check_targets(az=-170.5))
        self.assertIn("Elevation target must be between", self.controller.check_targets(el=90.5))
        self.assertIn("Elevation target must be between", self.controller.check_targets(el=-91))

    def test_table_edge_validation(self):
        # Edge angles should be refused in table mode
        self.assertIn("last edge angle", self.controller.check_table_edges(az=170.0))
        self.assertIn("last edge angle", self.controller.check_table_edges(az=-170.0))
        self.assertIn("last edge angle", self.controller.check_table_edges(el=90.0))
        self.assertIn("last edge angle", self.controller.check_table_edges(el=-90.0))

        # Non-edge angles should pass
        self.assertIsNone(self.controller.check_table_edges(az=160.0, el=80.0))
        self.assertIsNone(self.controller.check_table_edges(az=0.0, el=0.0))

    def test_travel_speed_calculations(self):
        # Standard calibration
        # Az: 500 RPM -> 10 deg in 3.5 s => 10 / 3.5 = 2.857 deg/s
        self.assertAlmostEqual(self.controller.az_deg_per_sec(500), 10.0 / 3.5, places=2)
        # El: 200 RPM -> 10 deg in 3.5 s => 10 / 3.5 = 2.857 deg/s
        self.assertAlmostEqual(self.controller.el_deg_per_sec(200), 10.0 / 3.5, places=2)

        # Table calibration
        # Az: 500 RPM -> 340 deg in 170 s => 2.0 deg/s
        self.assertAlmostEqual(self.controller.table_az_deg_per_sec(500), 2.0, places=2)
        # El: 300 RPM -> 180 deg in 44 s => 180 / 44 = 4.091 deg/s
        self.assertAlmostEqual(self.controller.table_el_deg_per_sec(300), 180.0 / 44.0, places=2)

    def test_zero_elevation(self):
        self.controller.el_position = 45.0
        self.controller.zero_elevation()
        self.assertEqual(self.controller.get_el_position(), 0.0)

    def test_config_save_and_load(self):
        steps = [
            {"az_speed": 500, "az_target": 45.0, "el_speed": 200, "el_target": 15.0},
            {"az_speed": 300, "az_target": 0.0, "el_speed": 100, "el_target": 0.0},
        ]
        self.controller.save_config("sweep_test", steps)
        names = self.controller.get_config_list()
        self.assertIn("sweep_test", names)

        loaded = self.controller.load_config("sweep_test")
        self.assertEqual(len(loaded), 2)
        self.assertEqual(loaded[0]["az_target"], 45.0)
        self.assertEqual(loaded[1]["el_target"], 0.0)

    def test_input_polarity_decoding(self):
        # Azimuth: X1 NC (active low), X2 NO (active high), X3 NC, X4 NC
        # If raw register = 0b0010 (bit 1 is 1 -> X2 is active high triggered)
        raw = 0b0010
        x1, x2, x3, x4 = self.controller._decode_inputs(raw, "az")
        self.assertTrue(x2)   # X2 triggered (bit 1 = 1)
        self.assertTrue(x1)   # X1 triggered (bit 0 = 0 and active low)

        # Elevation: all active low (NC)
        # raw = 0b0000 -> all triggered
        el_x1, el_x2, el_x3, el_x4 = self.controller._decode_inputs(0, "el")
        self.assertTrue(el_x1)
        self.assertTrue(el_x2)
        self.assertTrue(el_x3)
        self.assertTrue(el_x4)

        # raw = 0b1111 -> none triggered
        el_x1, el_x2, el_x3, el_x4 = self.controller._decode_inputs(0b1111, "el")
        self.assertFalse(el_x1)
        self.assertFalse(el_x2)

    def test_manager_status_and_joystick(self):
        status = self.manager.status()
        self.assertIn("az", status)
        self.assertIn("el", status)
        self.assertIn("az_speed", status)
        self.assertIn("el_speed", status)
        self.assertIn("limits", status)
        self.assertIn("joystick", status)
        self.assertFalse(status["joystick"])

        # Toggle joystick
        self.assertTrue(self.manager.toggle_joystick(True))
        self.assertTrue(self.manager.status()["joystick"])
        self.assertFalse(self.manager.toggle_joystick(False))
        self.assertFalse(self.manager.status()["joystick"])


from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.routers import dual_axis_apu_router
from app.deps import require_permission


class TestDualAxisAPURouter(unittest.TestCase):

    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(dual_axis_apu_router.router)
        # Override jammer read and write permissions to allow test requests
        read_dep = dual_axis_apu_router._read.dependency
        write_dep = dual_axis_apu_router._write.dependency
        self.app.dependency_overrides[read_dep] = lambda: {"sub": "test", "role": "ADMIN"}
        self.app.dependency_overrides[write_dep] = lambda: {"sub": "test", "role": "ADMIN"}
        self.client = TestClient(self.app)

    def tearDown(self):
        self.client.close()

    def test_get_status_endpoint(self):
        res = self.client.get("/dual-apu/status")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("az", data)
        self.assertIn("el", data)
        self.assertIn("limits", data)

    def test_speed_endpoint(self):
        res = self.client.post("/dual-apu/speed", json={"axis": "az", "rpm": 600})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["az_speed"], 600)

        # Rejection above limit
        res_bad = self.client.post("/dual-apu/speed", json={"axis": "az", "rpm": 1200})
        self.assertEqual(res_bad.status_code, 400)

    def test_table_speed_endpoint(self):
        res = self.client.post("/dual-apu/table/speed", json={"axis": "az", "rpm": 1400})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["table_az_speed"], 1400)

        res_bad = self.client.post("/dual-apu/table/speed", json={"axis": "az", "rpm": 1600})
        self.assertEqual(res_bad.status_code, 400)

    def test_table_motion_edge_protection(self):
        # Edge angle 170 should be rejected
        res = self.client.post("/dual-apu/table/motion", json={"az_angle": 170.0})
        self.assertEqual(res.status_code, 400)
        self.assertIn("last edge angle", res.json()["detail"]["error"])

    def test_sequence_flow(self):
        # Clear sequence
        res_clr = self.client.post("/dual-apu/sequence/clear")
        self.assertEqual(res_clr.status_code, 200)

        # Add step
        res_add = self.client.post(
            "/dual-apu/sequence/add",
            json={"az_speed": 400, "az_target": 25.0, "el_speed": 150, "el_target": 10.0},
        )
        self.assertEqual(res_add.status_code, 200)
        self.assertEqual(res_add.json()["step_count"], 1)

        # Save config
        res_save = self.client.post("/dual-apu/sequence/save", json={"name": "test_cfg"})
        self.assertEqual(res_save.status_code, 200)

        # List configs
        res_list = self.client.get("/dual-apu/sequence/configs")
        self.assertEqual(res_list.status_code, 200)
        self.assertIn("test_cfg", res_list.json()["configs"])

    def test_action_endpoint(self):
        # Stop action
        res = self.client.post("/dual-apu/action", json={"action": "stop"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "Stopped")

        # Unknown action
        res_unk = self.client.post("/dual-apu/action", json={"action": "invalid_action"})
        self.assertEqual(res_unk.status_code, 400)


if __name__ == "__main__":
    unittest.main()
