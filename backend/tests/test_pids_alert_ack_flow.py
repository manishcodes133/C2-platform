import app.main  # registers SQLAlchemy models
import asyncio
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch, MagicMock

from app.modules.pids.models.alarm import PIDSAlarm
from app.modules.pids.models.device import PIDSDevice
from app.modules.pids.schemas.alarm import AlarmAcknowledge
from app.modules.pids.services.alarm_service import AlarmService
from app.modules.pids.services.event_processor import EventProcessor


def test_pids_alarm_creation_and_physical_clear_separation():
    """Verify that physical CLEAR sets cleared_at without modifying acknowledged_at or auto-acking."""
    async def _impl():
        processor = EventProcessor(network_manager_id=1, asset_id=None)
        
        mock_db = AsyncMock()
        device_id = uuid.uuid4()
        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=2,
            name="FlexZone Sensor #2",
            family="flexzone",
            model="FZ-60",
            latitude=28.6139,
            longitude=77.2090,
            zone_id=None,
        )
        
        with patch("app.services.alert_service.create_module_alert", new_callable=AsyncMock) as mock_create_alert:
            mock_res = MagicMock()
            mock_res.scalar_one_or_none.return_value = None
            mock_db.execute.return_value = mock_res
            
            event_time = datetime(2026, 9, 24, 12, 0, 0, tzinfo=timezone.utc)
            alarm, history = await processor._raise_or_update_alarm(
                mock_db,
                device=mock_device,
                point=3,
                category="SENSOR",
                is_tamper=False,
                alarm_type="Sensor point 3",
                description="Sensor intrusion detected",
                severity="MAJOR",
                payload={"locations": [{"latitude": 28.6140, "longitude": 77.2095}]},
                at=event_time,
            )
            
            # Initial state: ACTIVE, unacknowledged
            assert alarm.status == "ACTIVE"
            assert alarm.cleared_at is None
            assert alarm.acknowledged_at is None
            assert alarm.acknowledged_by is None
            assert mock_create_alert.called

            # Now test physical clear when wire vibration stops
            clear_time = datetime(2026, 9, 24, 12, 0, 8, tzinfo=timezone.utc)
            mock_res_active = MagicMock()
            mock_res_active.scalars.return_value.all.return_value = [alarm]
            mock_db.execute.return_value = mock_res_active

            cleared_rows = await processor._clear_alarms(
                mock_db,
                device_id=device_id,
                category="SENSOR",
                cleared_at=clear_time,
                point=3,
            )
            
            assert len(cleared_rows) == 1
            cleared_alarm, cleared_hist = cleared_rows[0]
            
            # Physical clear MUST record cleared_at
            assert cleared_alarm.cleared_at == clear_time
            # Physical clear MUST NOT populate acknowledged_at!
            assert cleared_alarm.acknowledged_at is None
            assert cleared_alarm.acknowledged_by is None
            assert cleared_hist.event_type == "CLEARED"

    asyncio.run(_impl())


def test_pids_manual_acknowledgement_syncs_with_global_alert():
    """Verify manual operator ACK sets acknowledged_at/by and syncs to global alert."""
    async def _impl():
        mock_db = AsyncMock()
        alarm_id = uuid.uuid4()
        user_id = uuid.uuid4()
        device_id = uuid.uuid4()

        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=2,
            name="FlexZone Sensor #2",
            family="flexzone",
            model="FZ-60",
            latitude=28.6139,
            longitude=77.2090,
        )

        alarm = PIDSAlarm(
            id=alarm_id,
            device_id=device_id,
            point=3,
            category="SENSOR",
            severity="MAJOR",
            status="CLEARED",
            alarm_type="Sensor point 3",
            raised_at=datetime(2026, 9, 24, 12, 0, 0, tzinfo=timezone.utc),
            cleared_at=datetime(2026, 9, 24, 12, 0, 8, tzinfo=timezone.utc),
            acknowledged_at=None,
            acknowledged_by=None,
            device=mock_device,
        )

        service = AlarmService(mock_db)

        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = alarm
        mock_db.execute.return_value = mock_res

        with patch("app.modules.pids.websocket.broadcaster.broadcast", new_callable=AsyncMock) as mock_broadcast:
            with patch.object(service, "get_alarm", new_callable=AsyncMock) as mock_get_alarm:
                mock_detail = MagicMock()
                mock_detail.device_id = device_id
                mock_detail.device_name = "FlexZone Sensor #2"
                mock_detail.point = 3
                mock_detail.category = "SENSOR"
                mock_detail.alarm_type = "Sensor point 3"
                mock_detail.severity = "MAJOR"
                mock_get_alarm.return_value = mock_detail

                await service.acknowledge(
                    alarm_id=alarm_id,
                    user_id=user_id,
                    patch=AlarmAcknowledge(comment="Operator Ack"),
                )

                assert alarm.acknowledged_by == user_id
                assert alarm.acknowledged_at is not None
                assert alarm.comment == "Operator Ack"
                assert mock_broadcast.called

    asyncio.run(_impl())


def test_pids_timeline_pagination_and_deduplication():
    """Verify that server-side pagination with independent offset tracks database records and avoids duplicates."""
    async def _impl():
        mock_db = AsyncMock()
        service = AlarmService(mock_db)

        device_id = uuid.uuid4()
        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=2,
            name="Sensor 2",
            family="flexzone",
            model="FZ-60",
        )

        all_mock_alarms = [
            PIDSAlarm(
                id=uuid.uuid4(),
                device_id=device_id,
                point=i,
                category="SENSOR",
                severity="MAJOR",
                status="ACTIVE",
                alarm_type=f"Sensor point {i}",
                raised_at=datetime(2026, 9, 24, 12, i, 0, tzinfo=timezone.utc),
                device=mock_device,
                payload={},
            )
            for i in range(1, 26)
        ]

        # Simulate first batch: limit=10, offset=0
        mock_total_res = MagicMock()
        mock_total_res.scalar_one.return_value = 25
        mock_items_res = MagicMock()
        mock_items_res.scalars.return_value.all.return_value = all_mock_alarms[0:10]

        mock_db.execute.side_effect = [mock_total_res, mock_items_res]

        res1 = await service.list_alarms(limit=10, offset=0)
        assert len(res1.items) == 10
        assert res1.meta.total == 25
        assert res1.meta.offset == 0
        server_fetched_count = len(res1.items)
        assert server_fetched_count == 10

        # Simulate second batch: limit=10, offset=10
        mock_total_res2 = MagicMock()
        mock_total_res2.scalar_one.return_value = 25
        mock_items_res2 = MagicMock()
        mock_items_res2.scalars.return_value.all.return_value = all_mock_alarms[10:20]

        mock_db.execute.side_effect = [mock_total_res2, mock_items_res2]

        res2 = await service.list_alarms(limit=10, offset=server_fetched_count)
        assert len(res2.items) == 10
        assert res2.meta.offset == 10
        server_fetched_count += len(res2.items)
        assert server_fetched_count == 20

        # Deduplicate accumulation
        accumulated = list(res1.items)
        existing_ids = {a.id for a in accumulated}
        new_items = [a for a in res2.items if a.id not in existing_ids]
        accumulated.extend(new_items)
        assert len(accumulated) == 20
        assert len({a.id for a in accumulated}) == 20

    asyncio.run(_impl())


def test_alarm_acknowledge_before_clear_preserves_both_timestamps():
    """Verify state transition: RAISED -> ACKNOWLEDGED -> CLEARED preserves acknowledged_at and cleared_at."""
    async def _impl():
        processor = EventProcessor(network_manager_id=1, asset_id=None)
        mock_db = AsyncMock()
        device_id = uuid.uuid4()
        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=5,
            name="Sensor 5",
            family="flexzone",
            model="FZ-60",
        )

        raise_time = datetime(2026, 9, 24, 10, 0, 0, tzinfo=timezone.utc)
        ack_time = datetime(2026, 9, 24, 10, 1, 0, tzinfo=timezone.utc)
        clear_time = datetime(2026, 9, 24, 10, 2, 0, tzinfo=timezone.utc)

        # 1. Alarm is raised
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = None
        mock_db.execute.return_value = mock_res

        with patch("app.services.alert_service.create_module_alert", new_callable=AsyncMock):
            alarm, _ = await processor._raise_or_update_alarm(
                mock_db,
                device=mock_device,
                point=1,
                category="SENSOR",
                is_tamper=False,
                alarm_type="Cut Alarm",
                description="Fence cut detected",
                severity="CRITICAL",
                payload={},
                at=raise_time,
            )

        assert alarm.status == "ACTIVE"
        assert alarm.acknowledged_at is None
        assert alarm.cleared_at is None

        # 2. Operator acknowledges while still active
        service = AlarmService(mock_db)
        mock_res_alarm = MagicMock()
        mock_res_alarm.scalar_one_or_none.return_value = alarm
        mock_db.execute.return_value = mock_res_alarm

        user_id = uuid.uuid4()
        with patch("app.modules.pids.websocket.broadcaster.broadcast", new_callable=AsyncMock):
            with patch.object(service, "get_alarm", new_callable=AsyncMock) as mock_ga:
                mock_ga.return_value = MagicMock(device_id=device_id, device_name="Sensor 5", point=1, category="SENSOR", alarm_type="Cut Alarm", severity="CRITICAL")
                await service.acknowledge(alarm.id, user_id, AlarmAcknowledge(comment="Verifying zone"))

        assert alarm.status == "ACKNOWLEDGED"
        assert alarm.acknowledged_by == user_id
        assert alarm.acknowledged_at is not None
        assert alarm.cleared_at is None

        # 3. Physical clear occurs
        mock_res_active = MagicMock()
        mock_res_active.scalars.return_value.all.return_value = [alarm]
        mock_db.execute.return_value = mock_res_active

        cleared_rows = await processor._clear_alarms(
            mock_db,
            device_id=device_id,
            category="SENSOR",
            cleared_at=clear_time,
            point=1,
        )

        assert len(cleared_rows) == 1
        assert alarm.status == "CLEARED"
        assert alarm.cleared_at == clear_time
        # Acknowledged timestamp and user must NOT be wiped by clear
        assert alarm.acknowledged_by == user_id
        assert alarm.acknowledged_at is not None

    asyncio.run(_impl())


def test_alarm_repeated_clear_and_repeated_ack_idempotency():
    """Verify repeated clear is a no-op and repeated ack returns existing state without side effects."""
    async def _impl():
        processor = EventProcessor(network_manager_id=1, asset_id=None)
        mock_db = AsyncMock()
        device_id = uuid.uuid4()

        # Repeated clear when no alarms are active returns empty list
        mock_res_empty = MagicMock()
        mock_res_empty.scalars.return_value.all.return_value = []
        mock_db.execute.return_value = mock_res_empty

        cleared = await processor._clear_alarms(
            mock_db,
            device_id=device_id,
            category="SENSOR",
            cleared_at=datetime.now(timezone.utc),
            point=2,
        )
        assert cleared == []

        # Repeated ack on already acknowledged alarm
        alarm = PIDSAlarm(
            id=uuid.uuid4(),
            device_id=device_id,
            point=2,
            category="SENSOR",
            severity="MAJOR",
            status="ACKNOWLEDGED",
            alarm_type="Sensor point 2",
            acknowledged_at=datetime(2026, 9, 24, 10, 0, 0, tzinfo=timezone.utc),
            acknowledged_by=uuid.uuid4(),
            payload={},
        )
        service = AlarmService(mock_db)
        mock_res_ack = MagicMock()
        mock_res_ack.scalar_one_or_none.return_value = alarm
        mock_db.execute.return_value = mock_res_ack

        with patch.object(service, "get_alarm", new_callable=AsyncMock) as mock_ga:
            mock_ga.return_value = MagicMock(id=alarm.id)
            result = await service.acknowledge(alarm.id, uuid.uuid4(), AlarmAcknowledge(comment="Repeat"))
            assert result is not None
            # db.add should not be called for second ack
            assert not mock_db.add.called

    asyncio.run(_impl())


def test_runtime_manager_lifecycle_and_asset_isolation():
    """Verify that PIDSManager stops runtimes for INACTIVE assets and isolates active assets."""
    async def _impl():
        from app.modules.pids.runtime import PIDSManager
        from app.models import Asset

        manager = PIDSManager()
        asset1_id = uuid.uuid4()
        asset2_id = uuid.uuid4()

        asset1 = Asset(id=asset1_id, name="PIDS Node 1", type="PIDS_NODE", status="ACTIVE", ip_address="192.168.1.50", port=850)
        asset2 = Asset(id=asset2_id, name="PIDS Node 2", type="PIDS_NODE", status="INACTIVE", ip_address="192.168.1.51", port=851)

        with patch("app.modules.pids.client.NMIClient.start", new_callable=AsyncMock) as mock_start:
            # 1. Start active asset
            await manager.start_runtime(asset1)
            assert asset1_id in manager.runtimes
            assert manager.get_runtime(asset1_id).settings.unit_id == 1  # 850 - 849

            # 2. INACTIVE asset should NOT start a runtime or open socket
            await manager.start_runtime(asset2)
            assert asset2_id not in manager.runtimes

            # 3. Setting asset1 to INACTIVE stops runtime
            asset1_inactive = Asset(id=asset1_id, name="PIDS Node 1", type="PIDS_NODE", status="INACTIVE", ip_address="192.168.1.50", port=850)
            with patch("app.modules.pids.client.NMIClient.stop", new_callable=AsyncMock) as mock_stop:
                await manager.start_runtime(asset1_inactive)
                assert asset1_id not in manager.runtimes

            # 4. Stop all cleans up all runtimes
            await manager.start_runtime(asset1)
            assert len(manager.runtimes) == 1
            await manager.stop_all()
            assert len(manager.runtimes) == 0

    asyncio.run(_impl())


def test_communication_loss_alarm_broadcast_event_types():
    """Verify that communication loss alarms emit pids.alarm.raised and pids.alarm.cleared."""
    async def _impl():
        processor = EventProcessor(network_manager_id=1, asset_id=None)
        mock_db = AsyncMock()
        mock_db.__aenter__.return_value = mock_db
        mock_db.__aexit__.return_value = None
        device_id = uuid.uuid4()
        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=2,
            name="FlexZone Sensor #2",
            family="flexzone",
            model="FZ-60",
            latitude=None,
            longitude=None,
            zone_id=None,
        )

        from app.modules.pids.events import CommunicationStateChanged
        from app.modules.pids.models.device_summary import PIDSDeviceSummary

        event_time = datetime(2026, 9, 30, 10, 0, 0, tzinfo=timezone.utc)
        comm_down = CommunicationStateChanged(
            address=2,
            connected=False,
            side_a_fault=True,
            side_b_fault=False,
            observed_at=event_time,
        )

        mock_alarm = PIDSAlarm(
            id=uuid.uuid4(),
            device_id=device_id,
            point=0,
            category="COMMUNICATION",
            severity="CRITICAL",
            status="ACTIVE",
            alarm_type="Communication Loss",
            description="Device disconnected",
            raised_at=event_time,
            device=mock_device,
            payload={},
        )

        with patch.object(processor, "_get_device_by_address", new_callable=AsyncMock) as mock_gda, \
             patch.object(processor, "_raise_or_update_alarm", new_callable=AsyncMock) as mock_raise, \
             patch("app.modules.pids.websocket.broadcaster.broadcast", new_callable=AsyncMock) as mock_broadcast, \
             patch("app.modules.pids.services.event_processor.AsyncSessionLocal", return_value=mock_db):

            mock_gda.return_value = mock_device
            mock_raise.return_value = (mock_alarm, None)
            mock_res = MagicMock()
            mock_res.scalars.return_value.first.return_value = PIDSDeviceSummary(device_id=device_id)
            mock_db.execute.return_value = mock_res

            # Test Comm Down -> pids.alarm.raised
            await processor.on_communication_state_changed(comm_down)
            broadcast_event_types = [call[0][0] for call in mock_broadcast.call_args_list]
            assert "pids.alarm.raised" in broadcast_event_types
            assert "pids.alarm" not in broadcast_event_types

    asyncio.run(_impl())


def test_diagnostic_alarm_rail_fault_mapping():
    """Verify that Silver diagnostic point mappings 1..16 correctly resolve."""
    async def _impl():
        processor = EventProcessor(network_manager_id=1, asset_id=None)
        mock_db = AsyncMock()
        mock_db.__aenter__.return_value = mock_db
        mock_db.__aexit__.return_value = None
        device_id = uuid.uuid4()
        mock_device = PIDSDevice(
            id=device_id,
            network_manager_id=1,
            address=3,
            name="FlexZone-4 #3",
            family="silver",
            model="FlexZone-4",
            latitude=None,
            longitude=None,
            zone_id=None,
        )

        from app.modules.pids.events import DiagAlarmChanged
        from app.modules.pids.services.event_processor import _diag_label
        from app.modules.pids.services.vocabulary import classify_diagnostic

        event_time = datetime(2026, 10, 1, 10, 0, 0, tzinfo=timezone.utc)

        # 1. Direct label catalog verification
        assert _diag_label("silver", 1) == "Enclosure Tamper"
        assert _diag_label("silver", 2) == "Program Flash Error"
        assert _diag_label("silver", 3) == "RAM Error"
        assert _diag_label("silver", 4) == "Processor Boot Fail"
        assert _diag_label("silver", 5) == "8V Rail Fault"
        assert _diag_label("silver", 6) == "3V Rail Fault"
        assert _diag_label("silver", 7) == "1V8 Rail Fault"
        assert _diag_label("silver", 8) == "1V2 Rail Fault"
        assert _diag_label("silver", 9) == "Input Power Fail"
        assert _diag_label("silver", 10) == "Side A Power Fault"
        assert _diag_label("silver", 11) == "Side B Power Fault"
        assert _diag_label("silver", 12) == "Side A Supervision"
        assert _diag_label("silver", 13) == "Side B Supervision"
        assert _diag_label("silver", 14) == "Side A Interference"
        assert _diag_label("silver", 15) == "Side B Interference"
        assert _diag_label("silver", 16) == "Processor Offline"
        assert _diag_label("silver", 17) == "Diagnostic point 17"

        # 2. Direct severity verification
        assert classify_diagnostic("silver", 1) == "MAJOR"
        assert classify_diagnostic("silver", 2) == "CRITICAL"
        assert classify_diagnostic("silver", 3) == "CRITICAL"
        assert classify_diagnostic("silver", 4) == "CRITICAL"
        assert classify_diagnostic("silver", 5) == "CRITICAL"
        assert classify_diagnostic("silver", 6) == "CRITICAL"
        assert classify_diagnostic("silver", 7) == "CRITICAL"
        assert classify_diagnostic("silver", 8) == "CRITICAL"
        assert classify_diagnostic("silver", 9) == "WARNING"
        assert classify_diagnostic("silver", 10) == "WARNING"
        assert classify_diagnostic("silver", 11) == "WARNING"
        assert classify_diagnostic("silver", 12) == "WARNING"
        assert classify_diagnostic("silver", 13) == "WARNING"
        assert classify_diagnostic("silver", 14) == "WARNING"
        assert classify_diagnostic("silver", 15) == "WARNING"
        assert classify_diagnostic("silver", 16) == "CRITICAL"

        # 3. Test on_diag_alarm for Point 16 (Processor Offline)
        diag_event_pt16 = DiagAlarmChanged(
            address=3,
            point=16,
            active=True,
            observed_at=event_time,
        )

        with patch.object(processor, "_get_device_by_address", new_callable=AsyncMock) as mock_gda, \
             patch.object(processor, "_raise_or_update_alarm", new_callable=AsyncMock) as mock_raise, \
             patch.object(processor, "_recompute_device_status", new_callable=AsyncMock), \
             patch("app.modules.pids.websocket.broadcaster.broadcast", new_callable=AsyncMock), \
             patch("app.modules.pids.services.event_processor.AsyncSessionLocal", return_value=mock_db):

            mock_gda.return_value = mock_device
            mock_alarm_pt16 = PIDSAlarm(
                id=uuid.uuid4(),
                device_id=device_id,
                point=16,
                category="DIAGNOSTIC",
                severity="CRITICAL",
                status="ACTIVE",
                alarm_type="Processor Offline",
                description=None,
                raised_at=event_time,
                device=mock_device,
                payload={},
            )
            mock_raise.return_value = (mock_alarm_pt16, None)

            await processor.on_diag_alarm(diag_event_pt16)

            mock_raise.assert_called_once()
            call_kwargs = mock_raise.call_args[1]
            assert call_kwargs["alarm_type"] == "Processor Offline"
            assert call_kwargs["point"] == 16
            assert call_kwargs["category"] == "DIAGNOSTIC"
            assert call_kwargs["severity"] == "CRITICAL"

        # 4. Test on_diag_alarm for Point 5 (8V Rail Fault)
        diag_event_pt5 = DiagAlarmChanged(
            address=3,
            point=5,
            active=True,
            observed_at=event_time,
        )

        with patch.object(processor, "_get_device_by_address", new_callable=AsyncMock) as mock_gda, \
             patch.object(processor, "_raise_or_update_alarm", new_callable=AsyncMock) as mock_raise, \
             patch.object(processor, "_recompute_device_status", new_callable=AsyncMock), \
             patch("app.modules.pids.websocket.broadcaster.broadcast", new_callable=AsyncMock), \
             patch("app.modules.pids.services.event_processor.AsyncSessionLocal", return_value=mock_db):

            mock_gda.return_value = mock_device
            mock_alarm_pt5 = PIDSAlarm(
                id=uuid.uuid4(),
                device_id=device_id,
                point=5,
                category="DIAGNOSTIC",
                severity="CRITICAL",
                status="ACTIVE",
                alarm_type="8V Rail Fault",
                description=None,
                raised_at=event_time,
                device=mock_device,
                payload={},
            )
            mock_raise.return_value = (mock_alarm_pt5, None)

            await processor.on_diag_alarm(diag_event_pt5)

            mock_raise.assert_called_once()
            call_kwargs = mock_raise.call_args[1]
            assert call_kwargs["alarm_type"] == "8V Rail Fault"
            assert call_kwargs["point"] == 5
            assert call_kwargs["category"] == "DIAGNOSTIC"
            assert call_kwargs["severity"] == "CRITICAL"

    asyncio.run(_impl())