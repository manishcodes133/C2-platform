"""
Admin Alert Management Backend Tests
====================================
Tests for:
1. Canonical Modules endpoint
2. Default Seeded Severities
3. Create severity
4. Update severity
5. Disable severity (soft-delete / is_active=False)
6. Create alert type
7. Update alert type
8. Disable alert type
9. Module filtering (filter alert types by module)
10. Duplicate alert code validation (reject duplicate code)
11. Invalid severity and module handling
12. Unsafe deletion prevention for severity (referenced by alert types or historical alerts)
13. Unsafe deletion prevention for alert type (referenced by historical alerts)
"""

import unittest
import uuid
import random
import httpx
from sqlalchemy import select, text, delete

import app.models  # Register all models for SQLAlchemy mappers
from app.main import app
from app.database import engine, AsyncSessionLocal
from app.models import AlertSeverity, AlertType, Alert, User, Role
from app.core.security import create_access_token


class TestAdminAlertManagement(unittest.IsolatedAsyncioTestCase):
    """Test suite for Admin Alert Management backend functionality."""

    async def asyncSetUp(self):
        await engine.dispose()
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

        # Clean up test severities & alert types from any previous runs
        async with AsyncSessionLocal() as session:
            # Delete any test alerts
            await session.execute(
                text("DELETE FROM alerts WHERE alert_name LIKE 'Historical Test Alert%'")
            )
            # Delete any test alert types
            await session.execute(
                text("DELETE FROM alert_types WHERE code LIKE 'TEST_%' OR code LIKE 'VMS_TRIPWIRE_%' OR code LIKE 'RADAR_TRACK_LOSS_%' OR code LIKE 'LIGHT_STATUS_%' OR code LIKE 'EF_CUT_%' OR code LIKE 'JAMMER_FREQ_FAIL_%' OR code LIKE 'AT_LINKED_%' OR code LIKE 'HIST_ALERT_TYPE_%'")
            )
            # Delete any non-default test severities
            await session.execute(
                text("DELETE FROM alert_severities WHERE code NOT IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')")
            )
            await session.commit()

            # Retrieve admin user
            admin_user = (
                await session.execute(
                    select(User).join(Role).where(Role.name == "ADMIN")
                )
            ).scalars().first()
            if admin_user:
                self.admin_id = str(admin_user.id)
                self.admin_token = create_access_token(
                    data={"sub": str(admin_user.id), "role": "ADMIN", "username": admin_user.username}
                )
            else:
                self.admin_id = str(uuid.uuid4())
                self.admin_token = create_access_token(
                    data={"sub": self.admin_id, "role": "ADMIN", "username": "admin"}
                )

        self.headers = {"Authorization": f"Bearer {self.admin_token}"}

    async def asyncTearDown(self):
        # Cleanup
        async with AsyncSessionLocal() as session:
            await session.execute(
                text("DELETE FROM alerts WHERE alert_name LIKE 'Historical Test Alert%'")
            )
            await session.execute(
                text("DELETE FROM alert_types WHERE code LIKE 'TEST_%' OR code LIKE 'VMS_TRIPWIRE_%' OR code LIKE 'RADAR_TRACK_LOSS_%' OR code LIKE 'LIGHT_STATUS_%' OR code LIKE 'EF_CUT_%' OR code LIKE 'JAMMER_FREQ_FAIL_%' OR code LIKE 'AT_LINKED_%' OR code LIKE 'HIST_ALERT_TYPE_%'")
            )
            await session.execute(
                text("DELETE FROM alert_severities WHERE code NOT IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')")
            )
            await session.commit()

        await self.client.aclose()
        await engine.dispose()

    # ── 1. Canonical Modules Endpoint ────────────────────────────────────────

    async def test_01_get_canonical_modules(self):
        """Verify GET /api/admin/alert-management/modules returns canonical modules."""
        res = await self.client.get("/api/admin/alert-management/modules", headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIsInstance(data, list)
        self.assertGreaterEqual(len(data), 13)

        module_ids = {m["id"] for m in data}
        expected_modules = {
            "RADAR", "C2_NODE", "DIRECTION_FINDER", "JAMMER",
            "ELECTRIC_FENCE", "VEHICLE", "SIGNAL_ANALYZER", "VMS",
            "PIDS_NODE", "CAMERA", "SAND_BOX", "LIGHT", "ACCESS_CONTROL"
        }
        for expected in expected_modules:
            self.assertIn(expected, module_ids, f"Expected canonical module '{expected}' not found.")

    # ── 2. Default Seeded Severities ─────────────────────────────────────────

    async def test_02_default_severities_present(self):
        """Verify default severities (Critical, High, Medium, Low) are seeded and ordered by priority."""
        res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertGreaterEqual(len(data), 4)

        codes = [s["code"] for s in data]
        self.assertIn("CRITICAL", codes)
        self.assertIn("HIGH", codes)
        self.assertIn("MEDIUM", codes)
        self.assertIn("LOW", codes)

        # Check priority sorting (Critical=1, High=2, Medium=3, Low=4)
        priorities = [s["priority"] for s in data]
        self.assertEqual(priorities, sorted(priorities))

    # ── 3. Create Severity ───────────────────────────────────────────────────

    async def test_03_create_severity(self):
        """Create a custom severity level and verify properties."""
        custom_code = f"URGENT_{uuid.uuid4().hex[:6].upper()}"
        payload = {
            "name": f"Urgent {uuid.uuid4().hex[:4]}",
            "code": custom_code,
            "priority": random.randint(50, 90),
            "color": "#8B5CF6",
            "description": "Urgent attention required",
            "is_active": True,
        }
        res = await self.client.post(
            "/api/admin/alert-management/severities",
            json=payload,
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["code"], custom_code)
        self.assertEqual(data["priority"], payload["priority"])
        self.assertEqual(data["color"], "#8B5CF6")
        self.assertTrue(data["is_active"])

    # ── 4. Update Severity ───────────────────────────────────────────────────

    async def test_04_update_severity(self):
        """Update an existing severity color and description."""
        unique_suffix = uuid.uuid4().hex[:6].upper()
        create_res = await self.client.post(
            "/api/admin/alert-management/severities",
            json={
                "name": f"Test Sev {unique_suffix}",
                "code": f"SEV_{unique_suffix}",
                "priority": random.randint(50, 90),
                "color": "#10B981",
                "description": "Initial description",
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        sev_id = create_res.json()["id"]

        # Update it
        update_res = await self.client.put(
            f"/api/admin/alert-management/severities/{sev_id}",
            json={
                "color": "#059669",
                "description": "Updated description",
            },
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)
        updated_data = update_res.json()
        self.assertEqual(updated_data["color"], "#059669")
        self.assertEqual(updated_data["description"], "Updated description")

    # ── 5. Disable Severity ──────────────────────────────────────────────────

    async def test_05_disable_severity(self):
        """Disable a severity by setting is_active=false."""
        unique_suffix = uuid.uuid4().hex[:6].upper()
        create_res = await self.client.post(
            "/api/admin/alert-management/severities",
            json={
                "name": f"Deactivate Test {unique_suffix}",
                "code": f"DEACT_{unique_suffix}",
                "priority": random.randint(50, 90),
                "color": "#94A3B8",
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        sev_id = create_res.json()["id"]

        # Disable via update
        update_res = await self.client.put(
            f"/api/admin/alert-management/severities/{sev_id}",
            json={"is_active": False},
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)
        self.assertFalse(update_res.json()["is_active"])

        # Check list with include_inactive=false
        active_list_res = await self.client.get(
            "/api/admin/alert-management/severities?include_inactive=false",
            headers=self.headers,
        )
        self.assertEqual(active_list_res.status_code, 200)
        active_ids = [s["id"] for s in active_list_res.json()]
        self.assertNotIn(sev_id, active_ids)

    # ── 6. Create Alert Type ─────────────────────────────────────────────────

    async def test_06_create_alert_type(self):
        """Create a new Alert Type mapped to a module and severity."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        self.assertEqual(sev_res.status_code, 200)
        critical_sev = next(s for s in sev_res.json() if s["code"] == "CRITICAL")

        unique_code = f"VMS_TRIPWIRE_{uuid.uuid4().hex[:6].upper()}"
        payload = {
            "module_id": "VMS",
            "name": "Tripwire Breach",
            "code": unique_code,
            "description": "Virtual tripwire line crossed by target",
            "severity_id": critical_sev["id"],
            "is_active": True,
        }
        res = await self.client.post(
            "/api/admin/alert-management/types",
            json=payload,
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data["module_id"], "VMS")
        self.assertEqual(data["module_name"], "VMS")
        self.assertEqual(data["code"], unique_code)
        self.assertEqual(data["severity_id"], critical_sev["id"])
        self.assertIsNotNone(data["severity"])
        self.assertEqual(data["severity"]["code"], "CRITICAL")

    # ── 7. Update Alert Type ─────────────────────────────────────────────────

    async def test_07_update_alert_type(self):
        """Update alert type severity mapping and name."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        sevs = sev_res.json()
        high_sev = next(s for s in sevs if s["code"] == "HIGH")
        medium_sev = next(s for s in sevs if s["code"] == "MEDIUM")

        unique_code = f"RADAR_TRACK_LOSS_{uuid.uuid4().hex[:6].upper()}"
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "RADAR",
                "name": "Target Lost",
                "code": unique_code,
                "description": "Radar lost track of primary target",
                "severity_id": high_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        at_id = create_res.json()["id"]

        # Update severity mapping to Medium
        update_res = await self.client.put(
            f"/api/admin/alert-management/types/{at_id}",
            json={
                "name": "Target Lost (Degraded)",
                "severity_id": medium_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)
        updated_data = update_res.json()
        self.assertEqual(updated_data["name"], "Target Lost (Degraded)")
        self.assertEqual(updated_data["severity_id"], medium_sev["id"])
        self.assertEqual(updated_data["severity"]["code"], "MEDIUM")

    # ── 8. Disable Alert Type ────────────────────────────────────────────────

    async def test_08_disable_alert_type(self):
        """Disable an alert type by setting is_active=false."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        low_sev = next(s for s in sev_res.json() if s["code"] == "LOW")

        unique_code = f"LIGHT_STATUS_{uuid.uuid4().hex[:6].upper()}"
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "LIGHT",
                "name": "Light State Changed",
                "code": unique_code,
                "severity_id": low_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        at_id = create_res.json()["id"]

        # Deactivate
        update_res = await self.client.put(
            f"/api/admin/alert-management/types/{at_id}",
            json={"is_active": False},
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)
        self.assertFalse(update_res.json()["is_active"])

        # Query active only
        list_res = await self.client.get(
            "/api/admin/alert-management/types?include_inactive=false",
            headers=self.headers,
        )
        active_ids = [t["id"] for t in list_res.json()]
        self.assertNotIn(at_id, active_ids)

    # ── 9. Module Filtering ──────────────────────────────────────────────────

    async def test_09_module_filtering(self):
        """Filter alert types by module (e.g. ELECTRIC_FENCE, RADAR)."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        critical_sev = next(s for s in sev_res.json() if s["code"] == "CRITICAL")

        ef_code = f"EF_CUT_{uuid.uuid4().hex[:6].upper()}"
        await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "ELECTRIC_FENCE",
                "name": "Fence Wire Cut",
                "code": ef_code,
                "severity_id": critical_sev["id"],
            },
            headers=self.headers,
        )

        # Filter by ELECTRIC_FENCE
        res = await self.client.get(
            "/api/admin/alert-management/types?module_id=ELECTRIC_FENCE",
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertGreaterEqual(len(data), 1)
        for item in data:
            self.assertEqual(item["module_id"], "ELECTRIC_FENCE")

        # Filter with alias 'electric-fence'
        alias_res = await self.client.get(
            "/api/admin/alert-management/types?module_id=electric-fence",
            headers=self.headers,
        )
        self.assertEqual(alias_res.status_code, 200)
        for item in alias_res.json():
            self.assertEqual(item["module_id"], "ELECTRIC_FENCE")

    # ── 10. Duplicate Alert Code Validation ──────────────────────────────────

    async def test_10_duplicate_alert_code_validation(self):
        """Reject creating an alert type with an already existing code."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        unique_code = f"JAMMER_FREQ_FAIL_{uuid.uuid4().hex[:6].upper()}"
        res1 = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "JAMMER",
                "name": "Frequency Failure",
                "code": unique_code,
                "severity_id": high_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(res1.status_code, 201)

        # Attempt to create duplicate
        res2 = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "JAMMER",
                "name": "Duplicate Failure",
                "code": unique_code,
                "severity_id": high_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(res2.status_code, 400)
        self.assertIn("already exists", res2.json().get("detail", ""))

    # ── 11. Invalid Severity and Module Handling ─────────────────────────────

    async def test_11_invalid_severity_and_module_handling(self):
        """Validate rejection when supplying invalid module_id or non-existent severity_id."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        valid_sev_id = sev_res.json()[0]["id"]
        fake_sev_id = str(uuid.uuid4())

        # Invalid module_id
        res_bad_module = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "NON_EXISTENT_MODULE_XYZ",
                "name": "Invalid Test",
                "code": f"INVALID_MOD_{uuid.uuid4().hex[:6].upper()}",
                "severity_id": valid_sev_id,
            },
            headers=self.headers,
        )
        self.assertIn(res_bad_module.status_code, [400, 422])

        # Non-existent severity_id
        res_bad_sev = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "RADAR",
                "name": "Invalid Sev Test",
                "code": f"INVALID_SEV_{uuid.uuid4().hex[:6].upper()}",
                "severity_id": fake_sev_id,
            },
            headers=self.headers,
        )
        self.assertEqual(res_bad_sev.status_code, 400)
        self.assertIn("does not exist", res_bad_sev.json().get("detail", ""))

    # ── 12. Unsafe Deletion Prevention for Severity ──────────────────────────

    async def test_12_unsafe_deletion_prevention_severity(self):
        """Prevent deleting a severity if referenced by an alert type or historical alert."""
        # 1. Create a severity
        sev_code = f"PROTECTED_SEV_{uuid.uuid4().hex[:6].upper()}"
        sev_res = await self.client.post(
            "/api/admin/alert-management/severities",
            json={
                "name": f"Protected Sev {uuid.uuid4().hex[:4]}",
                "code": sev_code,
                "priority": random.randint(50, 90),
                "color": "#EC4899",
            },
            headers=self.headers,
        )
        self.assertEqual(sev_res.status_code, 201)
        sev_id = sev_res.json()["id"]

        # 2. Attach an alert type to this severity
        at_code = f"AT_LINKED_{uuid.uuid4().hex[:6].upper()}"
        at_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "PIDS_NODE",
                "name": "PIDS Linked Alert",
                "code": at_code,
                "severity_id": sev_id,
            },
            headers=self.headers,
        )
        self.assertEqual(at_res.status_code, 201)

        # 3. Attempt to delete severity without force_deactivate -> must fail with 409 Conflict
        del_res = await self.client.delete(
            f"/api/admin/alert-management/severities/{sev_id}",
            headers=self.headers,
        )
        self.assertEqual(del_res.status_code, 409)
        self.assertIn("referenced by", del_res.json().get("detail", ""))

        # 4. Safe deactivation via force_deactivate query flag
        deact_res = await self.client.delete(
            f"/api/admin/alert-management/severities/{sev_id}?force_deactivate=true",
            headers=self.headers,
        )
        self.assertEqual(deact_res.status_code, 200)
        self.assertEqual(deact_res.json().get("status"), "deactivated")

    # ── 13. Unsafe Deletion Prevention for Alert Type ────────────────────────

    async def test_13_unsafe_deletion_prevention_alert_type(self):
        """Prevent deleting an alert type if historical runtime alerts reference it."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        # 1. Create an alert type
        at_code = f"HIST_ALERT_TYPE_{uuid.uuid4().hex[:6].upper()}"
        at_name = f"Historical Test Alert {uuid.uuid4().hex[:4]}"
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "ACCESS_CONTROL",
                "name": at_name,
                "code": at_code,
                "severity_id": high_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        at_id = create_res.json()["id"]

        # 2. Insert a historical runtime alert referencing this alert type
        async with AsyncSessionLocal() as session:
            runtime_alert = Alert(
                id=uuid.uuid4(),
                alert_name=at_name,
                alert_type=at_code,
                severity="HIGH",
                status="NEW",
                description="Historical alert record",
            )
            session.add(runtime_alert)
            await session.commit()

        # 3. Attempt to delete alert type -> must fail with 409 Conflict
        del_res = await self.client.delete(
            f"/api/admin/alert-management/types/{at_id}",
            headers=self.headers,
        )
        self.assertEqual(del_res.status_code, 409)
        self.assertIn("historical", del_res.json().get("detail", ""))

        # 4. Safe deactivation via force_deactivate
        deact_res = await self.client.delete(
            f"/api/admin/alert-management/types/{at_id}?force_deactivate=true",
            headers=self.headers,
        )
        self.assertEqual(deact_res.status_code, 200)
        self.assertEqual(deact_res.json().get("status"), "deactivated")


if __name__ == "__main__":
    unittest.main()
