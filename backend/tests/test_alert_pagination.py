import unittest
import httpx
from sqlalchemy import select
from app.main import app
from app.database import engine, AsyncSessionLocal
from app.models import User, Role
from app.core.security import create_access_token


class TestAlertPagination(unittest.IsolatedAsyncioTestCase):
    """Test suite for Operator Alert Feed 50-batch pagination, filters, and backward compatibility."""

    async def asyncSetUp(self):
        await engine.dispose()
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

        async with AsyncSessionLocal() as session:
            admin_user = (
                await session.execute(
                    select(User).join(Role).where(Role.name == "ADMIN")
                )
            ).scalars().first()
            if admin_user:
                self.token = create_access_token(
                    data={"sub": str(admin_user.id), "role": "ADMIN", "username": admin_user.username}
                )
            else:
                self.token = create_access_token(
                    data={"sub": "test-operator-id", "role": "OPERATOR", "username": "operator"}
                )

        self.headers = {"Authorization": f"Bearer {self.token}"}

    async def asyncTearDown(self):
        await self.client.aclose()
        await engine.dispose()

    async def test_paginated_alerts_initial_batch_50(self):
        """Verify limit=50 returns at most 50 items and metadata."""
        resp = await self.client.get("/alerts?limit=50&offset=0", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        self.assertIn("items", data)
        self.assertIn("total", data)
        self.assertIn("limit", data)
        self.assertIn("offset", data)
        self.assertIn("has_more", data)
        self.assertIn("tab_counts", data)
        self.assertIn("severity_counts", data)

        self.assertEqual(data["limit"], 50)
        self.assertEqual(data["offset"], 0)
        self.assertLessEqual(len(data["items"]), 50)
        if data["total"] > 50:
            self.assertEqual(len(data["items"]), 50)
            self.assertTrue(data["has_more"])

    async def test_paginated_alerts_second_batch_and_no_duplicates(self):
        """Verify second page (offset=50) loads distinct next items without duplicates."""
        resp1 = await self.client.get("/alerts?limit=50&offset=0", headers=self.headers)
        self.assertEqual(resp1.status_code, 200)
        data1 = resp1.json()

        if data1["total"] > 50:
            resp2 = await self.client.get("/alerts?limit=50&offset=50", headers=self.headers)
            self.assertEqual(resp2.status_code, 200)
            data2 = resp2.json()

            page1_ids = {item["id"] for item in data1["items"]}
            page2_ids = {item["id"] for item in data2["items"]}

            # Disjoint sets: no duplicate alerts across pages
            self.assertEqual(len(page1_ids.intersection(page2_ids)), 0)
            self.assertEqual(data2["offset"], 50)

    async def test_paginated_alerts_filtering_status(self):
        """Verify status filtering applies to paginated dataset and tab counts."""
        resp = await self.client.get("/alerts?status=NEW&limit=50&offset=0", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        for alert in data["items"]:
            self.assertEqual(alert["status"], "NEW")

    async def test_paginated_alerts_filtering_severity(self):
        """Verify severity filtering applies to paginated dataset."""
        resp = await self.client.get("/alerts?severity=CRITICAL&limit=50&offset=0", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        for alert in data["items"]:
            self.assertEqual(alert["severity"], "CRITICAL")

    async def test_paginated_alerts_sorting(self):
        """Verify sort_by parameter order."""
        resp = await self.client.get("/alerts?sort_by=created_at_desc&limit=50&offset=0", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        if len(data["items"]) >= 2:
            first_ts = data["items"][0]["created_at"]
            second_ts = data["items"][1]["created_at"]
            self.assertGreaterEqual(first_ts, second_ts)

    async def test_legacy_unpaginated_returns_list(self):
        """Verify requests without limit return a flat list for backward compatibility."""
        resp = await self.client.get("/alerts", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIsInstance(data, list)
