"""
Tests for DF Intelligence — Step 13: TDOA Clock Synchronization & Timing Quality
================================================================================
Comprehensive verification of:
1. Clock offset sign convention (corrected = raw - offset)
2. Raw timestamp immutability and precision preservation (integer nanoseconds)
3. Clock uncertainty propagation (sigma_clock = sqrt(sigma_i^2 + sigma_ref^2))
4. Controlled enums, status transitions, and quality scoring
5. Staleness detection (valid_until expiration, sync_age > max_age)
6. Section 44 physical scenario: clock uncertainty dominating arrival difference
7. Multi-receiver TDOA pairwise calculation with corrected timestamps
8. Non-exclusion of diagnostics: unsynchronized receivers audited with reason codes
"""

from datetime import datetime, timezone, timedelta
import math
import unittest

import app.modules.vms.models  # Register SQLAlchemy mappers

from app.services.df_clock_sync_service import (
    ClockSyncStatus,
    SyncQualityClass,
    SyncSource,
    TimestampSource,
    TimestampResolution,
    TDOAEligibility,
    apply_clock_offset,
    combine_clock_uncertainties,
    evaluate_clock_sync_state,
    datetime_to_epoch_ns,
    epoch_ns_to_datetime,
    DEFAULT_CLOCK_SYNC_MAX_AGE_SEC,
    REASON_CLOCK_NOT_SYNCHRONIZED,
    REASON_CLOCK_SYNC_STALE,
    REASON_SYNC_RECORD_EXPIRED,
    REASON_CLOCK_UNCERTAINTY_HIGH,
)
from app.services.df_tdoa_service import (
    calculate_tdoa,
    TDOAEngine,
    ReceiverTimingObservation,
)


class TestDFClockSynchronization(unittest.TestCase):
    """Unit tests for Step 13 Clock Synchronization & Timing Quality."""

    def setUp(self):
        self.base_time = datetime(2026, 9, 14, 10, 0, 0, tzinfo=timezone.utc)
        self.base_epoch_ns = datetime_to_epoch_ns(self.base_time)

    def test_01_clock_offset_sign_convention(self):
        """
        RULE:
        clock_offset = t_receiver_clock - t_reference
        corrected_time = raw_receiver_time - clock_offset
        """
        # Case A: Receiver clock is fast by +500 ns
        raw_dt = self.base_time
        offset_ns = 500.0  # ahead by 500 ns
        corr_dt, corr_ns = apply_clock_offset(raw_dt, offset_ns=offset_ns)
        expected_ns = self.base_epoch_ns - 500
        self.assertEqual(corr_ns, expected_ns)
        self.assertEqual(corr_dt, epoch_ns_to_datetime(expected_ns))

        # Case B: Receiver clock is slow by -300 ns
        offset_ns_neg = -300.0  # behind by 300 ns
        corr_dt_neg, corr_ns_neg = apply_clock_offset(raw_dt, offset_ns=offset_ns_neg)
        expected_ns_neg = self.base_epoch_ns + 300
        self.assertEqual(corr_ns_neg, expected_ns_neg)
        self.assertEqual(corr_dt_neg, epoch_ns_to_datetime(expected_ns_neg))

    def test_02_raw_timestamp_immutability(self):
        """Confirm raw timestamps are strictly immutable and distinct from corrected timestamps."""
        raw_dt = self.base_time
        state = evaluate_clock_sync_state(
            receiver_id="RX-01",
            raw_timestamp=raw_dt,
            sync_record_or_dict={
                "clock_offset_ns": 250.0,
                "clock_uncertainty_ns": 20.0,
                "sync_status": "SYNCED",
                "sync_timestamp": raw_dt,
            },
        )
        self.assertEqual(state.raw_arrival_timestamp, raw_dt)
        self.assertEqual(state.raw_arrival_timestamp_ns, self.base_epoch_ns)
        self.assertNotEqual(state.raw_arrival_timestamp_ns, state.corrected_arrival_timestamp_ns)
        self.assertEqual(state.corrected_arrival_timestamp_ns, self.base_epoch_ns - 250)

    def test_03_sub_microsecond_integer_nanosecond_precision(self):
        """Preserve sub-microsecond integer nanosecond precision without floating point loss."""
        # 123,456,789 nanoseconds offset
        offset_ns = 123456789.0
        corr_dt, corr_ns = apply_clock_offset(self.base_time, offset_ns=offset_ns)
        self.assertEqual(corr_ns, self.base_epoch_ns - 123456789)
        self.assertIsInstance(corr_ns, int)

    def test_04_clock_uncertainty_propagation(self):
        """Independent Gaussian clock uncertainty propagation: sigma = sqrt(sigma_i^2 + sigma_ref^2)."""
        # 30 ns and 40 ns -> sqrt(900 + 1600) = 50 ns
        combined_ns = combine_clock_uncertainties(30.0, 40.0, correlation_coef=0.0)
        self.assertAlmostEqual(combined_ns, 50.0, places=4)

        # Correlated clocks (e.g. common GNSS constellation / shared clock, rho = 0.5)
        # sqrt(30^2 + 40^2 - 2*0.5*30*40) = sqrt(2500 - 1200) = sqrt(1300) ~= 36.0555
        combined_correlated = combine_clock_uncertainties(30.0, 40.0, correlation_coef=0.5)
        self.assertAlmostEqual(combined_correlated, math.sqrt(1300.0), places=4)

    def test_05_controlled_enums_and_quality_classes(self):
        """Verify controlled enums and synchronization quality classification."""
        # Low uncertainty (< 30 ns) -> EXCELLENT
        state_exc = evaluate_clock_sync_state(
            receiver_id="RX-EXC",
            raw_timestamp=self.base_time,
            sync_record_or_dict={
                "clock_offset_ns": 10.0,
                "clock_uncertainty_ns": 15.0,
                "sync_status": "SYNCED",
                "sync_timestamp": self.base_time,
            },
        )
        self.assertEqual(state_exc.sync_status, ClockSyncStatus.SYNCED)
        self.assertEqual(state_exc.sync_quality, SyncQualityClass.EXCELLENT)
        self.assertGreaterEqual(state_exc.sync_quality_score, 90.0)
        self.assertEqual(state_exc.tdoa_eligibility, TDOAEligibility.ELIGIBLE)

        # Degraded uncertainty (e.g. 70 ns) -> FAIR
        state_fair = evaluate_clock_sync_state(
            receiver_id="RX-FAIR",
            raw_timestamp=self.base_time,
            sync_record_or_dict={
                "clock_offset_ns": 20.0,
                "clock_uncertainty_ns": 180.0,
                "sync_status": "SYNCED",
                "sync_timestamp": self.base_time,
            },
        )
        self.assertEqual(state_fair.sync_status, ClockSyncStatus.DEGRADED)
        self.assertEqual(state_fair.sync_quality, SyncQualityClass.FAIR)
        self.assertEqual(state_fair.tdoa_eligibility, TDOAEligibility.DEGRADED)

        # UNSYNCED -> EXCLUDED
        state_unsynced = evaluate_clock_sync_state(
            receiver_id="RX-BAD",
            raw_timestamp=self.base_time,
            sync_record_or_dict={
                "sync_status": "UNSYNCED",
                "sync_timestamp": self.base_time,
            },
        )
        self.assertEqual(state_unsynced.sync_status, ClockSyncStatus.UNSYNCED)
        self.assertEqual(state_unsynced.tdoa_eligibility, TDOAEligibility.EXCLUDED)
        self.assertIn(REASON_CLOCK_NOT_SYNCHRONIZED, state_unsynced.reason_codes)

    def test_06_temporal_validity_and_staleness(self):
        """Check detection of expired validity intervals and excessive sync age."""
        # Expired validity interval
        expired_time = self.base_time - timedelta(minutes=10)
        state_expired = evaluate_clock_sync_state(
            receiver_id="RX-EXP",
            raw_timestamp=self.base_time,
            sync_record_or_dict={
                "clock_offset_ns": 5.0,
                "clock_uncertainty_ns": 20.0,
                "sync_status": "SYNCED",
                "sync_timestamp": expired_time,
                "valid_until": self.base_time - timedelta(seconds=1),
            },
        )
        self.assertEqual(state_expired.sync_status, ClockSyncStatus.STALE)
        self.assertEqual(state_expired.tdoa_eligibility, TDOAEligibility.EXCLUDED)
        self.assertIn(REASON_SYNC_RECORD_EXPIRED, state_expired.reason_codes)

        # Sync age exceeding max_sync_age_sec (default 120s)
        old_sync_time = self.base_time - timedelta(seconds=180)
        state_old = evaluate_clock_sync_state(
            receiver_id="RX-OLD",
            raw_timestamp=self.base_time,
            sync_record_or_dict={
                "clock_offset_ns": 5.0,
                "clock_uncertainty_ns": 20.0,
                "sync_status": "SYNCED",
                "sync_timestamp": old_sync_time,
            },
            max_sync_age_sec=120.0,
        )
        self.assertEqual(state_old.sync_status, ClockSyncStatus.STALE)
        self.assertEqual(state_old.tdoa_eligibility, TDOAEligibility.EXCLUDED)
        self.assertIn(REASON_CLOCK_SYNC_STALE, state_old.reason_codes)

    def test_07_section_44_clock_uncertainty_dominates(self):
        """
        SECTION 44 PHYSICAL EXAMPLE:
        True arrival difference = 100 ns
        Receiver clock error / uncertainty = 500 ns
        -> Raw TDOA is dominated by clock error and unreliable.
        -> System must degrade TDOA quality to WEAK or INVALID with explicit diagnostics.
        """
        # Construct observations where true delta is 100 ns, but clock uncertainty is 500 ns
        # RX1: reference, uncertainty 350 ns
        # RX2: receiver, uncertainty 350 ns -> combined sqrt(350^2 + 350^2) = 494.97 ns (~500 ns)
        t_ref = self.base_time
        t_rx2 = self.base_time + timedelta(microseconds=0.1)  # 100 ns later

        observations = [
            {
                "receiver_id": "RX-REF",
                "lat": 12.9716,
                "lon": 77.5946,
                "timestamp": t_ref.isoformat(),
                "raw_arrival_timestamp_ns": self.base_epoch_ns,
                "snr": 30.0,
                "clock_offset": 0.0,
                "clock_uncertainty": 3.5e-7,  # 350 ns
                "clock_sync_status": "SYNCED",
            },
            {
                "receiver_id": "RX-02",
                "lat": 12.9750,
                "lon": 77.5980,
                "timestamp": t_ref.isoformat(),
                "raw_arrival_timestamp_ns": self.base_epoch_ns + 100,  # 100 ns true arrival diff
                "snr": 30.0,
                "clock_offset": 0.0,
                "clock_uncertainty": 3.5e-7,  # 350 ns
                "clock_sync_status": "SYNCED",
            },
        ]

        result = calculate_tdoa(
            observations=observations,
            configured_reference_id="RX-REF",
        )

        self.assertEqual(len(result.measurements), 1)
        meas = result.measurements[0]
        # Clock uncertainty must dominate: 494.97 ns > 100 ns
        self.assertGreater(meas.clock_uncertainty_seconds * 1.0e9, 450.0)
        # Quality MUST NOT be HIGH! It must be degraded to WEAK or INVALID
        self.assertIn(meas.quality_class, ["WEAK", "INVALID", "DEGRADED"])
        self.assertIn("CLOCK_UNCERTAINTY_HIGH", meas.reason_codes)

    def test_08_pairwise_tdoa_with_corrected_timestamps(self):
        """
        Test reference-relative TDOA calculation using corrected timestamps:
        t_corrected = t_raw - clock_offset
        delta_t_i1 = t_corr_i - t_corr_1
        """
        # Ref RX1: raw = T, offset = +100 ns -> corrected = T - 100 ns
        # Rx RX2:  raw = T + 400 ns, offset = -50 ns -> corrected = (T + 400) - (-50) = T + 450 ns
        # Corrected TDOA = (T + 450) - (T - 100) = +550 ns = 0.55 us
        t_ref = self.base_time

        observations = [
            {
                "receiver_id": "RX-REF",
                "lat": 12.9716,
                "lon": 77.5946,
                "timestamp": t_ref.isoformat(),
                "raw_arrival_timestamp_ns": self.base_epoch_ns,
                "snr": 25.0,
                "clock_offset_ns": 100.0,  # +100 ns
                "clock_uncertainty_ns": 20.0,  # 20 ns
                "clock_sync_status": "SYNCED",
            },
            {
                "receiver_id": "RX-02",
                "lat": 12.9800,
                "lon": 77.6000,
                "timestamp": t_ref.isoformat(),
                "raw_arrival_timestamp_ns": self.base_epoch_ns + 400,  # +400 ns raw
                "snr": 25.0,
                "clock_offset_ns": -50.0,  # -50 ns
                "clock_uncertainty_ns": 20.0,  # 20 ns
                "clock_sync_status": "SYNCED",
            },
        ]

        result = calculate_tdoa(
            observations=observations,
            configured_reference_id="RX-REF",
        )

        self.assertEqual(len(result.measurements), 1)
        meas = result.measurements[0]
        # Raw diff was 400 ns, corrected diff is 550 ns
        self.assertAlmostEqual(meas.tdoa_nanoseconds, 550.0, delta=1.0)
        self.assertAlmostEqual(meas.receiver_clock_offset_ns, -50.0, delta=0.1)
        self.assertAlmostEqual(meas.reference_clock_offset_ns, 100.0, delta=0.1)

    def test_09_unsynchronized_receiver_exclusion_diagnostics(self):
        """
        Do NOT hide unsynchronized receivers:
        Unsynchronized receivers must be excluded from TDOA pairs under strict_sync,
        but explicitly audited in result.receivers with machine-readable reasons.
        """
        observations = [
            {
                "receiver_id": "RX-SYNC-1",
                "lat": 12.9716,
                "lon": 77.5946,
                "timestamp": self.base_time.isoformat(),
                "snr": 25.0,
                "clock_offset": 0.0,
                "clock_uncertainty": 2.0e-8,
                "clock_sync_status": "SYNCED",
            },
            {
                "receiver_id": "RX-SYNC-2",
                "lat": 12.9750,
                "lon": 77.5980,
                "timestamp": (self.base_time + timedelta(microseconds=0.2)).isoformat(),
                "snr": 25.0,
                "clock_offset": 0.0,
                "clock_uncertainty": 2.0e-8,
                "clock_sync_status": "SYNCED",
            },
            {
                "receiver_id": "RX-UNSYNC-3",
                "lat": 12.9800,
                "lon": 77.6050,
                "timestamp": self.base_time.isoformat(),
                "snr": 25.0,
                "clock_offset": 0.0,
                "clock_uncertainty": 1.0e-6,
                "clock_sync_status": "UNSYNCED",  # Explicitly unsynced!
            },
        ]

        result = calculate_tdoa(observations=observations, strict_sync=True)

        # Pair between RX-SYNC-2 and RX-SYNC-1 should exist
        self.assertEqual(len(result.measurements), 1)
        self.assertEqual(result.measurements[0].receiver_id, "RX-SYNC-2")

        # RX-UNSYNC-3 must NOT be hidden; it must be in result.receivers with EXCLUDED eligibility
        rx3_audit = next((r for r in result.receivers if r["receiver_id"] == "RX-UNSYNC-3"), None)
        self.assertIsNotNone(rx3_audit, "Unsynchronized receiver must be present in receivers audit list")
        self.assertEqual(rx3_audit["tdoa_eligibility"], "EXCLUDED")
        self.assertEqual(rx3_audit["sync_status"], "UNSYNCED")
        self.assertIn("CLOCK_NOT_SYNCHRONIZED", rx3_audit["reason_codes"])

    def test_10_database_model_and_batch_loading(self):
        """Verify DB model schema mapping and audit fields."""
        from app.models import DFReceiverClockSync
        rec = DFReceiverClockSync(
            receiver_id="TEST-RX-01",
            sync_source="GNSS",
            sync_reference="SYSTEM_TIME_REFERENCE",
            clock_offset_ns=15.5,
            clock_offset_sec=1.55e-8,
            clock_uncertainty_ns=25.0,
            clock_uncertainty_sec=2.5e-8,
            sync_status="SYNCED",
            sync_quality_score=95.0,
            sync_quality="EXCELLENT",
            sync_timestamp=self.base_time,
            valid_from=self.base_time,
            valid_until=self.base_time + timedelta(hours=1),
            timestamp_source="RECEIVER_HARDWARE",
            timestamp_resolution="NANOSECOND",
            is_active=True,
        )
        self.assertEqual(rec.receiver_id, "TEST-RX-01")
        self.assertEqual(rec.clock_offset_ns, 15.5)
        self.assertEqual(rec.sync_quality, "EXCELLENT")
        self.assertTrue(rec.is_active)


if __name__ == "__main__":
    unittest.main()
