"""
Test Radar History REST Router Endpoints
Validates /api/radar/history, /api/radar/history/summary, /api/radar/history/targets/{target_id},
and /api/radar/history/export using httpx.AsyncClient.
"""
import asyncio
import unittest
import httpx

from app.main import app


class TestRadarHistoryRouter(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(cls.loop)

    @classmethod
    def tearDownClass(cls):
        cls.loop.close()

    def run_async(self, coro):
        return self.loop.run_until_complete(coro)

    def test_01_all_endpoints(self):
        async def _test():
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                # 1. GET /api/radar/history
                r1 = await client.get("/api/radar/history?page=1&page_size=10")
                self.assertEqual(r1.status_code, 200)
                d1 = r1.json()
                self.assertIn("items", d1)
                self.assertIn("total", d1)
                self.assertIn("page", d1)
                self.assertIn("page_size", d1)
                self.assertIn("total_pages", d1)

                # 2. GET /api/radar/history/summary
                r2 = await client.get("/api/radar/history/summary")
                self.assertEqual(r2.status_code, 200)
                d2 = r2.json()
                self.assertIn("total_events", d2)
                self.assertIn("unique_targets", d2)
                self.assertIn("active_tracks", d2)
                self.assertIn("reporting_radars", d2)
                self.assertIn("per_radar", d2)

                # 3. GET /api/radar/history/targets/NON_EXISTENT
                r3 = await client.get("/api/radar/history/targets/NON_EXISTENT")
                self.assertEqual(r3.status_code, 200)
                d3 = r3.json()
                self.assertEqual(d3["target_id"], "NON_EXISTENT")
                self.assertEqual(d3["total_observations"], 0)
                self.assertIn("events", d3)

                # 4. GET /api/radar/history/export
                r4 = await client.get("/api/radar/history/export")
                self.assertEqual(r4.status_code, 200)
                self.assertTrue(r4.headers.get("content-type", "").startswith("text/csv"))
                self.assertIn("attachment; filename=radar_detection_history_", r4.headers.get("content-disposition", ""))
                first_line = r4.text.splitlines()[0]
                self.assertIn("Event ID", first_line)
                self.assertIn("Radar Name", first_line)
                self.assertIn("Target ID", first_line)
                self.assertIn("Range (km)", first_line)

        self.run_async(_test())


if __name__ == "__main__":
    unittest.main()
