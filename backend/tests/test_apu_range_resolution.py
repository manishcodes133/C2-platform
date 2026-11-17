"""Which range the APU aims with: the reading's, the operator's, or the DF asset's circle range."""

import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

from app.routers import apu_router


def body(range_km=None, system_id="DF2"):
    return SimpleNamespace(range_km=range_km, system_id=system_id)


async def resolve(b, context=None, circle=None, configured=None):
    with mock.patch.object(apu_router, "get_df_circle_range_m", mock.AsyncMock(return_value=circle)), \
         mock.patch.object(apu_router, "configured_default_range_m", return_value=configured):
        return await apu_router._resolve_range(b, context or {})


class TestRangeResolution(unittest.IsolatedAsyncioTestCase):
    async def test_range_in_the_reading_is_used_first(self):
        r = await resolve(body(), {"range_m": 15170.0}, circle=8000.0)
        self.assertEqual(r, (15170.0, "reading", 8000.0, "circle_range"))

    async def test_without_a_reading_range_the_df_circle_range_is_used(self):
        r = await resolve(body(), {}, circle=8000.0)
        self.assertEqual(r, (8000.0, "circle_range", 8000.0, "circle_range"))

    async def test_operator_range_wins_over_everything(self):
        r = await resolve(body(range_km=2.5), {"range_m": 15170.0}, circle=8000.0)
        self.assertEqual(r, (2500.0, "operator", 2500.0, "operator"))

    async def test_configured_setting_is_only_the_last_resort(self):
        r = await resolve(body(), {}, circle=None, configured=4000.0)
        self.assertEqual(r, (4000.0, "configured", 4000.0, "configured"))
        r = await resolve(body(), {}, circle=8000.0, configured=4000.0)
        self.assertEqual(r[1], "circle_range")

    async def test_reading_range_is_used_even_without_any_fallback(self):
        r = await resolve(body(), {"range_m": 1200.0}, circle=None, configured=None)
        self.assertEqual(r, (1200.0, "reading", None, None))

    async def test_no_range_anywhere_is_a_clear_400_not_a_guess(self):
        with self.assertRaises(HTTPException) as cm:
            await resolve(body(), {}, circle=None, configured=None)
        self.assertEqual(cm.exception.status_code, 400)
        self.assertIn("Circle Range", cm.exception.detail)


if __name__ == "__main__":
    unittest.main()
