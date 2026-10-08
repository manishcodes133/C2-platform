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
from app.models import AlertSeverity, AlertType, Alert, User, Role, Asset
from app.core.security import create_access_token


class TestAdminAlertManagement(unittest.IsolatedAsyncioTestCase):
    """Test suite for Admin Alert Management backend functionality."""

    async def asyncSetUp(self):
        await engine.dispose()
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

        # Ensure database is bootstrapped with default severities & camera alert types
        from app.core.db_bootstrap import _bootstrap_default_alert_severities, _bootstrap_default_camera_alert_types
        async with engine.begin() as conn:
            await _bootstrap_default_alert_severities(conn)
            await _bootstrap_default_camera_alert_types(conn)

        # Clean up test severities & alert types from any previous runs
        async with AsyncSessionLocal() as session:
            # Delete any test alerts
            await session.execute(
                text("DELETE FROM alerts WHERE alert_name LIKE 'Historical Test Alert%'")
            )
            # Delete any test-specific alert types (preserve canonical module predefined alert types)
            await session.execute(
                text("DELETE FROM alert_types WHERE code LIKE 'TEST_%' OR code LIKE 'CUSTOM_%' OR code LIKE '%_CUSTOM_%' OR code LIKE 'AT_LINKED_%' OR code LIKE 'HIST_ALERT_TYPE_%' OR code LIKE 'GLASS_BREAK_%' OR code LIKE 'TESTMOD_%' OR name LIKE 'Duplicate Name Test%' OR name LIKE 'Test Custom%'")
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
                text("DELETE FROM alert_types WHERE code LIKE 'TEST_%' OR code LIKE 'CUSTOM_%' OR code LIKE '%_CUSTOM_%' OR code LIKE 'AT_LINKED_%' OR code LIKE 'HIST_ALERT_TYPE_%' OR code LIKE 'GLASS_BREAK_%' OR code LIKE 'TESTMOD_%' OR name LIKE 'Duplicate Name Test%' OR name LIKE 'Test Custom%'")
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

        unique_suffix = uuid.uuid4().hex[:6].upper()
        unique_code = f"VMS_TRIPWIRE_{unique_suffix}"
        payload = {
            "module_id": "VMS",
            "name": f"Tripwire Breach {unique_suffix}",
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

        unique_suffix = uuid.uuid4().hex[:6].upper()
        unique_code = f"RADAR_TRACK_LOSS_{unique_suffix}"
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "RADAR",
                "name": f"Target Lost {unique_suffix}",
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
                "name": f"Target Lost (Degraded) {unique_suffix}",
                "severity_id": medium_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)
        updated_data = update_res.json()
        self.assertEqual(updated_data["name"], f"Target Lost (Degraded) {unique_suffix}")
        self.assertEqual(updated_data["severity_id"], medium_sev["id"])
        self.assertEqual(updated_data["severity"]["code"], "MEDIUM")

    # ── 8. Disable Alert Type ────────────────────────────────────────────────

    async def test_08_disable_alert_type(self):
        """Disable an alert type by setting is_active=false."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        low_sev = next(s for s in sev_res.json() if s["code"] == "LOW")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        unique_code = f"LIGHT_STATUS_{unique_suffix}"
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "LIGHT",
                "name": f"Light State Changed {unique_suffix}",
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
                "name": f"Fence Wire Cut {uuid.uuid4().hex[:4]}",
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

        unique_suffix = uuid.uuid4().hex[:6].upper()
        unique_code = f"JAMMER_FREQ_FAIL_{unique_suffix}"
        res1 = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "JAMMER",
                "name": f"Frequency Failure {unique_suffix}",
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
                "name": f"Duplicate Failure {unique_suffix}",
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

    # ── 14. Camera Predefined & Custom Alert Types with Stable Codes ─────────

    async def test_14_camera_predefined_and_custom_alert_types(self):
        """Verify Camera predefined alert types and custom alert type creation for Camera and VMS."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        self.assertEqual(sev_res.status_code, 200)
        critical_sev = next(s for s in sev_res.json() if s["code"] == "CRITICAL")
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        # Stable predefined Camera alert types
        camera_types = [
            ("ANPR", "ANPR_DETECTED"),
            ("Person Fallen", "PERSON_FALLEN"),
            ("Camera Intrusion", "INTRUSION_DETECTED"),
            ("Line Crossing", "LINE_CROSSING"),
            ("Motion Detection", "MOTION_DETECTED"),
            ("FIRE_DETECTED", "FIRE_DETECTED"),
            ("CROWD_DETECTED", "CROWD_DETECTED"),
        ]

        # 1. Query all CAMERA alert types - all 7 predefined types must belong to CAMERA
        cam_list_res = await self.client.get(
            "/api/admin/alert-management/types?module_id=CAMERA",
            headers=self.headers,
        )
        self.assertEqual(cam_list_res.status_code, 200)
        cam_list = cam_list_res.json()
        cam_codes = {t["code"] for t in cam_list}
        for _, expected_code in camera_types:
            self.assertIn(expected_code, cam_codes, f"Expected {expected_code} in CAMERA module types")

        # 2. Query all VMS alert types - none of the 7 predefined camera types should belong to VMS
        vms_list_res = await self.client.get(
            "/api/admin/alert-management/types?module_id=VMS",
            headers=self.headers,
        )
        self.assertEqual(vms_list_res.status_code, 200)
        vms_list = vms_list_res.json()
        vms_codes = {t["code"] for t in vms_list}
        for _, expected_code in camera_types:
            self.assertNotIn(expected_code, vms_codes, f"Predefined camera type {expected_code} must NOT appear under VMS")

        created_ids = []
        try:
            # 3. Custom Camera alert type: Glass Break Detection -> GLASS_BREAK_DETECTED
            custom_cam_res = await self.client.post(
                "/api/admin/alert-management/types",
                json={
                    "module_id": "CAMERA",
                    "name": "Glass Break Detection",
                    "code": f"GLASS_BREAK_{uuid.uuid4().hex[:6].upper()}",
                    "severity_id": critical_sev["id"],
                    "description": "Acoustic glass breakage sensor triggered",
                },
                headers=self.headers,
            )
            self.assertEqual(custom_cam_res.status_code, 201)
            custom_cam_data = custom_cam_res.json()
            self.assertEqual(custom_cam_data["module_id"], "CAMERA")
            self.assertEqual(custom_cam_data["severity"]["code"], "CRITICAL")
            created_ids.append(custom_cam_data["id"])

            # 4. Custom VMS alert type: VMS Stream Lost -> VMS_CUSTOM_STREAM_LOST
            custom_vms_res = await self.client.post(
                "/api/admin/alert-management/types",
                json={
                    "module_id": "VMS",
                    "name": "VMS Stream Lost",
                    "code": f"VMS_CUSTOM_{uuid.uuid4().hex[:6].upper()}",
                    "severity_id": high_sev["id"],
                    "description": "VMS integration stream connection lost",
                },
                headers=self.headers,
            )
            self.assertEqual(custom_vms_res.status_code, 201)
            custom_vms_data = custom_vms_res.json()
            self.assertEqual(custom_vms_data["module_id"], "VMS")
            self.assertEqual(custom_vms_data["severity"]["code"], "HIGH")
            created_ids.append(custom_vms_data["id"])
        finally:
            # Cleanup created custom alert types
            async with AsyncSessionLocal() as session:
                for cid in created_ids:
                    await session.execute(text(f"DELETE FROM alert_types WHERE id = '{cid}'"))
                await session.commit()

    # ── 15. Duplicate Name Validation Within Module ──────────────────────────

    async def test_15_duplicate_name_within_module_rejected(self):
        """Reject creating an alert type with duplicate name within the same module."""
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        low_sev = next(s for s in sev_res.json() if s["code"] == "LOW")

        code_1 = f"TEST_DUP1_{uuid.uuid4().hex[:6].upper()}"
        code_2 = f"TEST_DUP2_{uuid.uuid4().hex[:6].upper()}"
        duplicate_name = f"Duplicate Name Test {uuid.uuid4().hex[:4]}"

        # First creation succeeds
        res1 = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "VMS",
                "name": duplicate_name,
                "code": code_1,
                "severity_id": low_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(res1.status_code, 201)
        created_id = res1.json()["id"]

        # Second creation with same name in same module must fail with 400
        res2 = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "VMS",
                "name": duplicate_name,
                "code": code_2,
                "severity_id": low_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(res2.status_code, 400)
        self.assertIn("already exists for module", res2.json().get("detail", ""))

        # Cleanup
        async with AsyncSessionLocal() as session:
            await session.execute(text(f"DELETE FROM alert_types WHERE id = '{created_id}'"))
            await session.commit()

    # ── 16. Dynamic Severity Resolution & Historical Immutability ────────────

    async def test_16_dynamic_severity_resolution_and_historical_immutability(self):
        """
        Verify:
        1. Admin creates alert type with MEDIUM severity.
        2. New alert receives MEDIUM severity.
        3. Admin updates alert type to HIGH severity.
        4. Subsequent new alert receives HIGH severity.
        5. Historical alert retains its original MEDIUM severity.
        """
        from app.services.alert_service import create_module_alert, get_alert_by_id

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        medium_sev = next(s for s in sev_res.json() if s["code"] == "MEDIUM")
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        type_code = f"TEST_ANPR_{unique_suffix}"

        # 1. Admin creates AlertType with MEDIUM severity
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "VMS",
                "name": f"Test ANPR {unique_suffix}",
                "code": type_code,
                "severity_id": medium_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        alert_type_id = create_res.json()["id"]

        alert1_id = None
        alert2_id = None

        try:
            async with AsyncSessionLocal() as session:
                # 2. Ingest first alert with fallback="LOW"
                a1 = await create_module_alert(
                    db=session,
                    alert_name=f"Historical Test Alert 1 {unique_suffix}",
                    alert_type=type_code,
                    severity="LOW",  # fallback
                    description="First incoming alert",
                    module_id="VMS",
                )
                alert1_id = uuid.UUID(a1["id"])
                self.assertEqual(a1["severity"], "MEDIUM")

            # 3. Admin updates AlertType severity to HIGH
            update_res = await self.client.put(
                f"/api/admin/alert-management/types/{alert_type_id}",
                json={"severity_id": high_sev["id"]},
                headers=self.headers,
            )
            self.assertEqual(update_res.status_code, 200)
            self.assertEqual(update_res.json()["severity"]["code"], "HIGH")

            async with AsyncSessionLocal() as session:
                # 4. Ingest second alert with fallback="LOW"
                a2 = await create_module_alert(
                    db=session,
                    alert_name=f"Historical Test Alert 2 {unique_suffix}",
                    alert_type=type_code,
                    severity="LOW",  # fallback
                    description="Second incoming alert after config change",
                    module_id="VMS",
                )
                alert2_id = uuid.UUID(a2["id"])
                # Must receive newly configured HIGH severity
                self.assertEqual(a2["severity"], "HIGH")

                # 5. Historical first alert must NEVER change - still MEDIUM
                a1_fresh = await get_alert_by_id(session, alert1_id)
                self.assertEqual(a1_fresh["severity"], "MEDIUM")

        finally:
            async with AsyncSessionLocal() as session:
                if alert1_id:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{alert1_id}'"))
                if alert2_id:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{alert2_id}'"))
                await session.execute(text(f"DELETE FROM alert_types WHERE id = '{alert_type_id}'"))
                await session.commit()

    # ── 17. Multi-Module Independent Severity Configurations ─────────────────

    async def test_17_multi_module_independent_severities(self):
        """
        Verify different modules (PIDS, Electric Fence, Radar, Vehicle, Camera, Access Control)
        independently resolve their configured severities.
        """
        from app.services.alert_service import create_module_alert

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        critical_sev = next(s for s in sev_res.json() if s["code"] == "CRITICAL")
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")
        medium_sev = next(s for s in sev_res.json() if s["code"] == "MEDIUM")
        low_sev = next(s for s in sev_res.json() if s["code"] == "LOW")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        pids_code = f"TEST_PIDS_INT_{unique_suffix}"
        ef_code = f"TEST_EF_ZONE_{unique_suffix}"
        veh_code = f"TEST_VEH_SPD_{unique_suffix}"
        ac_code = f"TEST_AC_DOOR_{unique_suffix}"

        configs = [
            ("PIDS_NODE", f"PIDS Intrusion {unique_suffix}", pids_code, critical_sev["id"], "CRITICAL"),
            ("ELECTRIC_FENCE", f"EF Cut {unique_suffix}", ef_code, high_sev["id"], "HIGH"),
            ("VEHICLE", f"Vehicle Overspeed {unique_suffix}", veh_code, medium_sev["id"], "MEDIUM"),
            ("ACCESS_CONTROL", f"Access Denied {unique_suffix}", ac_code, low_sev["id"], "LOW"),
        ]

        created_type_ids = []
        created_alert_ids = []

        try:
            for mod_id, name, code, sev_id, _ in configs:
                res = await self.client.post(
                    "/api/admin/alert-management/types",
                    json={
                        "module_id": mod_id,
                        "name": name,
                        "code": code,
                        "severity_id": sev_id,
                    },
                    headers=self.headers,
                )
                self.assertEqual(res.status_code, 201)
                created_type_ids.append(res.json()["id"])

            async with AsyncSessionLocal() as session:
                for mod_id, _, code, _, expected_sev in configs:
                    alert = await create_module_alert(
                        db=session,
                        alert_name=f"Historical Test Alert {code}",
                        alert_type=code,
                        severity="LOW",  # generic fallback
                        description=f"Runtime event for {mod_id}",
                        module_id=mod_id,
                    )
                    self.assertEqual(alert["severity"], expected_sev)
                    created_alert_ids.append(alert["id"])

        finally:
            async with AsyncSessionLocal() as session:
                for aid in created_alert_ids:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{aid}'"))
                for tid in created_type_ids:
                    await session.execute(text(f"DELETE FROM alert_types WHERE id = '{tid}'"))
                await session.commit()

    # ── 18. Fallback on Missing or Disabled Configuration ────────────────────

    async def test_18_fallback_on_unconfigured_or_disabled_alert_type(self):
        """
        Verify missing or disabled AlertType configurations fall back to incoming runtime severity.
        """
        from app.services.alert_service import create_module_alert

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        critical_sev = next(s for s in sev_res.json() if s["code"] == "CRITICAL")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        disabled_code = f"TEST_DIS_{unique_suffix}"
        unconfigured_code = f"TEST_UNCONF_{unique_suffix}"

        # Create a disabled AlertType
        res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "VMS",
                "name": f"Disabled Type {unique_suffix}",
                "code": disabled_code,
                "severity_id": critical_sev["id"],
                "is_active": False,
            },
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 201)
        type_id = res.json()["id"]

        created_alerts = []
        try:
            async with AsyncSessionLocal() as session:
                # 1. Unconfigured alert type uses fallback severity
                a_unconf = await create_module_alert(
                    db=session,
                    alert_name=f"Historical Test Alert Unconf {unique_suffix}",
                    alert_type=unconfigured_code,
                    severity="HIGH",  # explicit fallback
                    module_id="RADAR",
                )
                self.assertEqual(a_unconf["severity"], "HIGH")
                created_alerts.append(a_unconf["id"])

                # 2. Disabled alert type uses fallback severity instead of configured CRITICAL
                a_dis = await create_module_alert(
                    db=session,
                    alert_name=f"Historical Test Alert Dis {unique_suffix}",
                    alert_type=disabled_code,
                    severity="MEDIUM",  # explicit fallback
                    module_id="VMS",
                )
                self.assertEqual(a_dis["severity"], "MEDIUM")
                created_alerts.append(a_dis["id"])

        finally:
            async with AsyncSessionLocal() as session:
                for aid in created_alerts:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{aid}'"))
                await session.execute(text(f"DELETE FROM alert_types WHERE id = '{type_id}'"))
                await session.commit()

    # ── 19. Operator Alerts Endpoint Reads Persisted Configured Severity ──────

    async def test_19_operator_alerts_read_persisted_severity(self):
        """
        Verify Operator Alerts (/api/alerts) return the persisted dynamically-resolved severity.
        """
        from app.services.alert_service import create_module_alert

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        type_code = f"TEST_OP_{unique_suffix}"

        # Create AlertType configured as HIGH
        create_res = await self.client.post(
            "/api/admin/alert-management/types",
            json={
                "module_id": "VMS",
                "name": f"Op Test {unique_suffix}",
                "code": type_code,
                "severity_id": high_sev["id"],
            },
            headers=self.headers,
        )
        self.assertEqual(create_res.status_code, 201)
        type_id = create_res.json()["id"]
        created_alert_id = None

        try:
            async with AsyncSessionLocal() as session:
                a = await create_module_alert(
                    db=session,
                    alert_name=f"Historical Test Alert Op {unique_suffix}",
                    alert_type=type_code,
                    severity="LOW",  # fallback
                    module_id="VMS",
                )
                created_alert_id = a["id"]
                self.assertEqual(a["severity"], "HIGH")

            # Query operator alerts list
            list_res = await self.client.get("/alerts", headers=self.headers)
            self.assertEqual(list_res.status_code, 200)
            alerts = list_res.json()
            matching = next((item for item in alerts if str(item["id"]) == str(created_alert_id)), None)
            self.assertIsNotNone(matching)
            self.assertEqual(matching["severity"], "HIGH")

        finally:
            async with AsyncSessionLocal() as session:
                if created_alert_id:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{created_alert_id}'"))
                await session.execute(text(f"DELETE FROM alert_types WHERE id = '{type_id}'"))
                await session.commit()

    # ── 20. Camera Ingestion Severity Consistency Across Views ───────────────

    async def test_20_camera_event_ingestion_severity_consistency_across_views(self):
        """
        Verify:
        1. Admin configures CAMERA ANPR_DETECTED as LOW.
        2. Ingest camera event via VMS EventService where provider sends raw severity='high'.
        3. Persisted Alert has module_id='CAMERA' and severity='LOW'.
        4. Persisted VMSCameraEvent has severity='low'.
        5. VMSCameraEvent.payload['severity'] has 'low'.
        6. Alert.other['severity'] has 'low'.
        7. Alert details query (used by SOP / Detail views) returns severity='LOW'.
        8. Historical alerts retain their historical severity.
        """
        from app.modules.vms.services.event_service import EventService
        from app.modules.vms.models import VMSCamera, VMSCameraEvent
        from app.services.alert_service import get_alert_by_id

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        low_sev = next(s for s in sev_res.json() if s["code"] == "LOW")
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        types_res = await self.client.get("/api/admin/alert-management/types?module_id=CAMERA", headers=self.headers)
        anpr_type = next((t for t in types_res.json() if t["code"] == "ANPR_DETECTED"), None)

        if anpr_type is None:
            create_res = await self.client.post(
                "/api/admin/alert-management/types",
                json={
                    "module_id": "CAMERA",
                    "name": "ANPR",
                    "code": "ANPR_DETECTED",
                    "severity_id": low_sev["id"],
                },
                headers=self.headers,
            )
            self.assertEqual(create_res.status_code, 201)
            type_id = create_res.json()["id"]
        else:
            type_id = anpr_type["id"]
            update_res = await self.client.put(
                f"/api/admin/alert-management/types/{type_id}",
                json={
                    "name": anpr_type["name"],
                    "code": "ANPR_DETECTED",
                    "severity_id": low_sev["id"],
                },
                headers=self.headers,
            )
            self.assertEqual(update_res.status_code, 200)

        test_cam_id = uuid.uuid4()
        created_event_id = None
        created_alert_id = None
        unique_suffix = uuid.uuid4().hex[:6].upper()

        test_asset_id = uuid.uuid4()
        try:
            async with AsyncSessionLocal() as session:
                # Create mock asset & camera
                asset = Asset(
                    id=test_asset_id,
                    name=f"Asset-{unique_suffix}",
                    type="CAMERA",
                    status="ACTIVE",
                )
                session.add(asset)
                await session.flush()

                cam = VMSCamera(
                    id=test_cam_id,
                    asset_id=test_asset_id,
                    name=f"Cam-{unique_suffix}",
                    provider_camera_id=f"dev-{unique_suffix}",
                    provider="i2v",
                    status="online",
                    is_selected=True,
                )
                session.add(cam)
                await session.commit()

                # 2. Ingest VMS event with provider sending 'high'
                event_svc = EventService(session)
                event_dict = {
                    "camera_id": str(test_cam_id),
                    "camera_name": f"Cam-{unique_suffix}",
                    "event_type": "ANPR_DETECTED",
                    "severity": "high",  # Provider sends 'high'
                    "title": f"Historical Test Alert ANPR {unique_suffix}",
                    "message": "Car plate detected",
                    "timestamp": "2026-09-30T10:00:00Z",
                }
                resp = await event_svc.ingest_event(event_data=event_dict, source_provider="i2v")
                self.assertIsNotNone(resp)
                created_event_id = uuid.UUID(str(resp.id))

                # 3. Verify VMSCameraEvent severity is resolved to 'low'
                evt_db = (
                    await session.execute(
                        select(VMSCameraEvent).where(VMSCameraEvent.id == created_event_id)
                    )
                ).scalar_one_or_none()
                self.assertIsNotNone(evt_db)
                self.assertEqual(evt_db.severity, "low")
                self.assertEqual(evt_db.payload.get("severity"), "low")

                # 4. Verify Alert in DB has severity='LOW'
                alert_q = await session.execute(
                    select(Alert).where(Alert.alert_name == f"Historical Test Alert ANPR {unique_suffix}")
                )
                alert_db = alert_q.scalar_one_or_none()
                self.assertIsNotNone(alert_db)
                created_alert_id = alert_db.id
                self.assertEqual(alert_db.severity, "LOW")
                self.assertEqual(alert_db.alert_type, "ANPR_DETECTED")
                self.assertEqual(alert_db.other.get("severity"), "low")

                # 5. Verify serialize_alert_row / get_alert_by_id returns LOW
                alert_detail = await get_alert_by_id(session, created_alert_id)
                self.assertIsNotNone(alert_detail)
                self.assertEqual(alert_detail["severity"], "LOW")
                self.assertEqual(alert_detail["alert_type"], "ANPR_DETECTED")
                self.assertEqual(alert_detail["other"]["severity"], "low")

        finally:
            async with AsyncSessionLocal() as session:
                await session.execute(text(f"DELETE FROM vms_camera_events WHERE camera_id = '{test_cam_id}'"))
                if created_event_id:
                    await session.execute(text(f"DELETE FROM vms_camera_events WHERE id = '{created_event_id}'"))
                await session.execute(text(f"DELETE FROM alerts WHERE asset_id = '{test_asset_id}'"))
                if created_alert_id:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{created_alert_id}'"))
                await session.execute(text(f"DELETE FROM vms_cameras WHERE id = '{test_cam_id}'"))
                await session.execute(text(f"DELETE FROM assets WHERE id = '{test_asset_id}'"))
                await session.commit()

            if anpr_type is not None:
                await self.client.put(
                    f"/api/admin/alert-management/types/{type_id}",
                    json={
                        "name": anpr_type["name"],
                        "code": "ANPR_DETECTED",
                        "severity_id": high_sev["id"],
                    },
                    headers=self.headers,
                )
            else:
                await self.client.delete(
                    f"/api/admin/alert-management/types/{type_id}",
                    headers=self.headers,
                )

    # ── 21. Predefined Camera Alert Types Full Regression ────────────────────

    async def test_21_camera_predefined_types_regression(self):
        """
        Verify complete regression requirements:
        1. All seven predefined types belong to CAMERA.
        2. They are not duplicated under VMS.
        3. Camera runtime ANPR resolves its configured severity through CAMERA.
        4. Historical alerts remain unchanged when config changes.
        5. Custom AlertTypes continue working for Camera and VMS.
        6. VMS provider integration remains functional.
        """
        from app.services.alert_service import create_module_alert, get_alert_by_id

        expected_predefined = [
            ("ANPR", "ANPR_DETECTED"),
            ("Person Fallen", "PERSON_FALLEN"),
            ("Camera Intrusion", "INTRUSION_DETECTED"),
            ("Line Crossing", "LINE_CROSSING"),
            ("Motion Detection", "MOTION_DETECTED"),
            ("FIRE_DETECTED", "FIRE_DETECTED"),
            ("CROWD_DETECTED", "CROWD_DETECTED"),
        ]

        # 1. Verify all 7 belong to CAMERA
        cam_res = await self.client.get("/api/admin/alert-management/types?module_id=CAMERA", headers=self.headers)
        self.assertEqual(cam_res.status_code, 200)
        cam_data = cam_res.json()
        cam_map = {t["code"]: t for t in cam_data}
        for _, code in expected_predefined:
            self.assertIn(code, cam_map, f"{code} must exist under CAMERA module")
            self.assertEqual(cam_map[code]["module_id"], "CAMERA")

        # 2. Verify none appear under VMS
        vms_res = await self.client.get("/api/admin/alert-management/types?module_id=VMS", headers=self.headers)
        self.assertEqual(vms_res.status_code, 200)
        vms_codes = {t["code"] for t in vms_res.json()}
        for _, code in expected_predefined:
            self.assertNotIn(code, vms_codes, f"{code} must NOT appear under VMS module")

        # 3. Test Camera runtime resolution against CAMERA module
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        sevs = {s["code"]: s["id"] for s in sev_res.json()}

        # Reconfigure ANPR under CAMERA to MEDIUM
        anpr_id = cam_map["ANPR_DETECTED"]["id"]
        update_res = await self.client.put(
            f"/api/admin/alert-management/types/{anpr_id}",
            json={"severity_id": sevs["MEDIUM"]},
            headers=self.headers,
        )
        self.assertEqual(update_res.status_code, 200)

        created_alert_ids = []
        try:
            async with AsyncSessionLocal() as session:
                # Ingest runtime alert for CAMERA ANPR
                alert1 = await create_module_alert(
                    db=session,
                    alert_name="Historical Test Alert ANPR Reg 1",
                    alert_type="ANPR_DETECTED",
                    severity="LOW",  # fallback
                    module_id="CAMERA",
                )
                self.assertEqual(alert1["severity"], "MEDIUM")
                self.assertEqual(alert1["alert_type"], "ANPR_DETECTED")
                created_alert_ids.append(uuid.UUID(alert1["id"]))

            # Reconfigure ANPR under CAMERA to CRITICAL
            update_res2 = await self.client.put(
                f"/api/admin/alert-management/types/{anpr_id}",
                json={"severity_id": sevs["CRITICAL"]},
                headers=self.headers,
            )
            self.assertEqual(update_res2.status_code, 200)

            async with AsyncSessionLocal() as session:
                # Ingest second alert
                alert2 = await create_module_alert(
                    db=session,
                    alert_name="Historical Test Alert ANPR Reg 2",
                    alert_type="ANPR_DETECTED",
                    severity="LOW",
                    module_id="CAMERA",
                )
                self.assertEqual(alert2["severity"], "CRITICAL")
                created_alert_ids.append(uuid.UUID(alert2["id"]))

                # 4. Verify historical alert 1 remains MEDIUM
                a1_fresh = await get_alert_by_id(session, created_alert_ids[0])
                self.assertEqual(a1_fresh["severity"], "MEDIUM")

        finally:
            async with AsyncSessionLocal() as session:
                for aid in created_alert_ids:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{aid}'"))
                await session.commit()

            # Restore original severity
            await self.client.put(
                f"/api/admin/alert-management/types/{anpr_id}",
                json={"severity_id": cam_map["ANPR_DETECTED"]["severity_id"]},
                headers=self.headers,
            )

    # ── 22. Predefined Types All 13 Modules Canonical Integrity ──────────────

    async def test_22_predefined_types_all_13_modules_canonical_integrity(self):
        """
        Verify all 13 canonical modules have their exact predefined types seeded in database
        and exposed via MODULE_ALERT_TYPES registry.
        """
        from app.core.module_registry import MODULE_ALERT_TYPES, CANONICAL_MODULES

        # 1. Verify MODULE_ALERT_TYPES covers all 13 canonical modules
        for mod_info in CANONICAL_MODULES:
            mod_id = mod_info["id"]
            self.assertIn(mod_id, MODULE_ALERT_TYPES, f"{mod_id} must be in MODULE_ALERT_TYPES")
            self.assertTrue(len(MODULE_ALERT_TYPES[mod_id]) > 0, f"{mod_id} must have predefined types")

        # 2. Check DB alert_types table for each module
        types_res = await self.client.get("/api/admin/alert-management/types", headers=self.headers)
        self.assertEqual(types_res.status_code, 200)
        all_types = types_res.json()

        # Group by module_id
        module_type_map = {}
        for item in all_types:
            module_type_map.setdefault(item["module_id"], []).append(item["code"])

        for mod, predefined_list in MODULE_ALERT_TYPES.items():
            db_codes = module_type_map.get(mod, [])
            for p in predefined_list:
                self.assertIn(
                    p["code"],
                    db_codes,
                    f"Predefined code {p['code']} for module {mod} must exist in DB alert_types",
                )

    # ── 23. Predefined Types API Endpoint ────────────────────────────────────

    async def test_23_predefined_types_api_endpoint(self):
        """
        Verify GET /api/admin/alert-management/predefined-types works both
        without parameters (returns dict of all modules) and with ?module_id= query.
        """
        # 1. Fetch all predefined types
        all_res = await self.client.get(
            "/api/admin/alert-management/predefined-types",
            headers=self.headers,
        )
        self.assertEqual(all_res.status_code, 200)
        data = all_res.json()
        self.assertIn("RADAR", data)
        self.assertIn("VEHICLE", data)
        self.assertIn("CAMERA", data)
        self.assertIn("ACCESS_CONTROL", data)
        self.assertTrue(any(p["code"] == "NEW_TRACK" for p in data["RADAR"]))
        self.assertTrue(any(p["code"] == "OVERSPEED" for p in data["VEHICLE"]))
        self.assertTrue(any(p["code"] == "DENIED" for p in data["ACCESS_CONTROL"]))

        # 2. Filter by specific module
        radar_res = await self.client.get(
            "/api/admin/alert-management/predefined-types?module_id=RADAR",
            headers=self.headers,
        )
        self.assertEqual(radar_res.status_code, 200)
        radar_data = radar_res.json()
        self.assertIn("RADAR", radar_data)
        self.assertNotIn("CAMERA", radar_data)
        self.assertTrue(any(p["code"] == "LOST_TRACK" for p in radar_data["RADAR"]))

        # 3. Case-insensitive module filter
        veh_res = await self.client.get(
            "/api/admin/alert-management/predefined-types?module_id=vehicle",
            headers=self.headers,
        )
        self.assertEqual(veh_res.status_code, 200)
        veh_data = veh_res.json()
        self.assertIn("VEHICLE", veh_data)

    # ── 24. Custom Alert Type Creation Across Multiple Modules ───────────────

    async def test_24_custom_alert_type_creation_across_all_modules(self):
        """
        Verify Custom option works identically across different modules (Radar, Jammer, Access Control, Light).
        Custom types persist, list under their module, and do not bleed into other modules.
        """
        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        high_sev = next(s for s in sev_res.json() if s["code"] == "HIGH")

        unique_suffix = uuid.uuid4().hex[:6].upper()
        custom_types = [
            ("RADAR", f"Custom Drone Swarm {unique_suffix}", f"CUST_RADAR_SWARM_{unique_suffix}"),
            ("JAMMER", f"Custom Jammer Overload {unique_suffix}", f"CUST_JAMMER_OVL_{unique_suffix}"),
            ("LIGHT", f"Custom Perimeter Flash {unique_suffix}", f"CUST_LIGHT_FLASH_{unique_suffix}"),
            ("ACCESS_CONTROL", f"Custom Tailgate Alarm {unique_suffix}", f"CUST_AC_TAILGATE_{unique_suffix}"),
        ]

        created_ids = []
        try:
            for mod_id, name, code in custom_types:
                res = await self.client.post(
                    "/api/admin/alert-management/types",
                    json={
                        "module_id": mod_id,
                        "name": name,
                        "code": code,
                        "severity_id": high_sev["id"],
                        "description": f"Custom test type for {mod_id}",
                    },
                    headers=self.headers,
                )
                self.assertEqual(res.status_code, 201, f"Failed to create custom type for {mod_id}: {res.text}")
                created_ids.append(res.json()["id"])

            # Verify each module only lists its own custom type
            for mod_id, name, code in custom_types:
                list_res = await self.client.get(
                    f"/api/admin/alert-management/types?module_id={mod_id}",
                    headers=self.headers,
                )
                self.assertEqual(list_res.status_code, 200)
                codes = [t["code"] for t in list_res.json()]
                self.assertIn(code, codes)

                # Ensure other custom codes do NOT appear in this module
                other_codes = [c for m, _, c in custom_types if m != mod_id]
                for oc in other_codes:
                    self.assertNotIn(oc, codes, f"Code {oc} should not appear under module {mod_id}")

        finally:
            async with AsyncSessionLocal() as session:
                for tid in created_ids:
                    await session.execute(text(f"DELETE FROM alert_types WHERE id = '{tid}'"))
                await session.commit()

    # ── 25. Runtime Severity Resolution for Multiple Modules ─────────────────

    async def test_25_runtime_severity_resolution_for_all_modules(self):
        """
        Verify generic runtime severity mapping:
        module_id + alert_type -> AlertType -> AlertSeverity -> alerts.severity
        works for Radar, Vehicle, Direction Finder, Signal Analyzer, and Sand Box.
        """
        from app.services.alert_service import create_module_alert

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        sevs = {s["code"]: s["id"] for s in sev_res.json()}

        # Verify predefined types resolve their configured severity when alert is ingested
        test_cases = [
            ("RADAR", "LOST_TRACK", "MEDIUM"),
            ("VEHICLE", "SOS", "CRITICAL"),
            ("ELECTRIC_FENCE", "EF_CUT", "CRITICAL"),
            ("JAMMER", "JAMMER_OVERHEAT", "HIGH"),
            ("ACCESS_CONTROL", "DENIED", "HIGH"),
        ]

        created_alerts = []
        try:
            async with AsyncSessionLocal() as session:
                for mod_id, alert_type, expected_sev in test_cases:
                    alert = await create_module_alert(
                        db=session,
                        alert_name=f"Historical Test Alert {mod_id} {alert_type}",
                        alert_type=alert_type,
                        severity="LOW",  # fallback if not resolved
                        description=f"Automated test event for {mod_id}",
                        module_id=mod_id,
                    )
                    self.assertEqual(
                        alert["severity"],
                        expected_sev,
                        f"Alert for {mod_id} {alert_type} expected {expected_sev} but got {alert['severity']}",
                    )
                    self.assertEqual(alert["alert_type"], alert_type)
                    created_alerts.append(alert["id"])

        finally:
            async with AsyncSessionLocal() as session:
                for aid in created_alerts:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{aid}'"))
                await session.commit()

    # ── 26. Historical Safety and Inactive Fallback Across Modules ───────────

    async def test_26_historical_safety_and_inactive_fallback_across_modules(self):
        """
        Verify that changing severity on a non-camera module (e.g. VEHICLE OVERSPEED)
        does NOT rewrite existing alerts, and deactivating falls back to incoming severity.
        """
        from app.services.alert_service import create_module_alert, get_alert_by_id

        sev_res = await self.client.get("/api/admin/alert-management/severities", headers=self.headers)
        sevs = {s["code"]: s["id"] for s in sev_res.json()}

        # Find VEHICLE OVERSPEED
        types_res = await self.client.get("/api/admin/alert-management/types?module_id=VEHICLE", headers=self.headers)
        self.assertEqual(types_res.status_code, 200)
        overspeed_type = next((t for t in types_res.json() if t["code"] == "OVERSPEED"), None)
        self.assertIsNotNone(overspeed_type)
        orig_sev_id = overspeed_type["severity_id"]
        type_id = overspeed_type["id"]

        created_alert_ids = []
        try:
            # 1. Set to LOW
            await self.client.put(
                f"/api/admin/alert-management/types/{type_id}",
                json={"severity_id": sevs["LOW"]},
                headers=self.headers,
            )

            async with AsyncSessionLocal() as session:
                # Ingest first alert -> LOW
                a1 = await create_module_alert(
                    db=session,
                    alert_name="Historical Safety Vehicle Alert 1",
                    alert_type="OVERSPEED",
                    severity="HIGH",  # fallback
                    module_id="VEHICLE",
                )
                self.assertEqual(a1["severity"], "LOW")
                created_alert_ids.append(uuid.UUID(a1["id"]))

            # 2. Update to CRITICAL
            await self.client.put(
                f"/api/admin/alert-management/types/{type_id}",
                json={"severity_id": sevs["CRITICAL"]},
                headers=self.headers,
            )

            async with AsyncSessionLocal() as session:
                # Ingest second alert -> CRITICAL
                a2 = await create_module_alert(
                    db=session,
                    alert_name="Historical Safety Vehicle Alert 2",
                    alert_type="OVERSPEED",
                    severity="LOW",  # fallback
                    module_id="VEHICLE",
                )
                self.assertEqual(a2["severity"], "CRITICAL")
                created_alert_ids.append(uuid.UUID(a2["id"]))

                # Historical a1 must still be LOW
                a1_fresh = await get_alert_by_id(session, created_alert_ids[0])
                self.assertEqual(a1_fresh["severity"], "LOW")

            # 3. Deactivate the alert type
            await self.client.put(
                f"/api/admin/alert-management/types/{type_id}",
                json={"is_active": False},
                headers=self.headers,
            )

            async with AsyncSessionLocal() as session:
                # Ingest third alert -> should fallback to incoming severity (MEDIUM)
                a3 = await create_module_alert(
                    db=session,
                    alert_name="Historical Safety Vehicle Alert 3",
                    alert_type="OVERSPEED",
                    severity="MEDIUM",  # explicit fallback
                    module_id="VEHICLE",
                )
                self.assertEqual(a3["severity"], "MEDIUM")
                created_alert_ids.append(uuid.UUID(a3["id"]))

        finally:
            async with AsyncSessionLocal() as session:
                for aid in created_alert_ids:
                    await session.execute(text(f"DELETE FROM alerts WHERE id = '{aid}'"))
                await session.commit()

            # Restore original active & severity
            await self.client.put(
                f"/api/admin/alert-management/types/{type_id}",
                json={"severity_id": orig_sev_id, "is_active": True},
                headers=self.headers,
            )


if __name__ == "__main__":
    unittest.main()

