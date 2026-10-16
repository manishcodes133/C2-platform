import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from app.modules.vms.config import I2VProviderConfig
from app.modules.vms.adapters.i2v_provider import I2VProvider
from app.modules.vms.adapters.milestone_provider import MilestoneProvider


class TestVMSPTZProviders(unittest.IsolatedAsyncioTestCase):
    """Unit tests for PTZ continuous movement and discrete actions across providers."""

    async def test_i2v_ptz_directional_and_stop_commands(self):
        """Verify i2V provider maps all directional, zoom, and stop commands correctly."""
        config = I2VProviderConfig(
            http_url="http://192.168.1.100:80",
            username="admin",
            password="password",
        )
        provider = I2VProvider(config)
        provider._client = AsyncMock()
        provider._client.get = AsyncMock(return_value={"status": "ok"})

        expected_mappings = {
            "up": "PtzUp",
            "down": "PtzDown",
            "left": "PtzLeft",
            "right": "PtzRight",
            "up-left": "PtzUpLeft",
            "up-right": "PtzUpRight",
            "down-left": "PtzDownLeft",
            "down-right": "PtzDownRight",
            "stop": "PtzStop",
            "zoom-in": "PtzZoomIn",
            "zoom-out": "PtzZoomOut",
            "zoom-stop": "PtzZoomStop",
        }

        camera_id = "cam-101"
        for action, expected_endpoint in expected_mappings.items():
            result = await provider.ptz(camera_id, action)
            self.assertEqual(result["status"], "ok")
            self.assertEqual(result["action"], expected_endpoint)
            provider._client.get.assert_called_with(
                f"/RestService/server/{expected_endpoint}",
                params={"cameraId": camera_id},
            )

    async def test_i2v_ptz_home_and_presets(self):
        """Verify i2V provider handles home (GoToPreset 1) and preset recall."""
        config = I2VProviderConfig(
            http_url="http://192.168.1.100:80",
            username="admin",
            password="password",
        )
        provider = I2VProvider(config)
        provider._client = AsyncMock()
        provider._client.get = AsyncMock(return_value=["1,Home Preset", "2,Gate"])

        # Home
        home_res = await provider.ptz("cam-101", "home")
        self.assertEqual(home_res["status"], "ok")
        self.assertEqual(home_res["action"], "preset")

        # Preset recall
        preset_res = await provider.ptz("cam-101", "preset", preset_id="2,Gate")
        self.assertEqual(preset_res["status"], "ok")
        self.assertEqual(preset_res["preset_id"], "2,Gate")

        # Presets list
        presets = await provider.ptz_get_presets("cam-101")
        self.assertEqual(len(presets), 2)
        self.assertEqual(presets[0]["name"], "Home Preset")
        self.assertTrue(presets[0]["is_home"])
        self.assertEqual(presets[1]["name"], "Gate")
        self.assertFalse(presets[1]["is_home"])

    async def test_milestone_ptz_relative_and_continuous_stop(self):
        """Verify Milestone provider handles directional relative deltas and stop commands."""
        provider = MilestoneProvider(
            host="https://192.168.1.200:443",
            username="admin",
            password="password",
        )
        provider._client = AsyncMock()
        provider._client.camera_endpoint = MagicMock(
            side_effect=lambda name, cid: f"/API/rest/v1/ptz/cameras/{cid}/{name}"
        )
        provider._client.post = AsyncMock(return_value={})

        camera_id = "milestone-cam-1"

        # Directional moves
        await provider.ptz(camera_id, "left")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_move",
            json={"pan": -1.0, "tilt": 0.0},
        )

        await provider.ptz(camera_id, "up-right")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_move",
            json={"pan": 0.7, "tilt": 0.7},
        )

        # Stop
        await provider.ptz(camera_id, "stop")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_stop",
            json={},
        )

        # Zoom in & Zoom stop
        await provider.ptz(camera_id, "zoom-in")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_move",
            json={"zoom": 1.0},
        )

        await provider.ptz(camera_id, "zoom-stop")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_stop",
            json={},
        )

        # Home
        await provider.ptz(camera_id, "home")
        provider._client.post.assert_called_with(
            f"/API/rest/v1/ptz/cameras/{camera_id}/ptz_home",
            json={},
        )
