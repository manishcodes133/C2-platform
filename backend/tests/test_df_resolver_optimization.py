"""
Tests for Direction Finder Asset/System ID Resolver Optimization
================================================================
Verifies:
1. network_node_id -> asset name ("11" -> "Guru1")
2. asset name -> asset name ("Guru1" -> "Guru1")
3. unknown identifier fallback ("999" -> "999")
4. Exactly 1 DB query on cache miss, 0 DB queries on cache hit
5. Dual-key indexing ("11" caches both "11" and "Guru1")
6. 100 concurrent requests coalesce into exactly 1 DB query
7. Concurrent distinct keys resolve without mutual blocking
8. Safe cache invalidation on asset/profile mutations
9. TTL expiration triggers reload
10. Negative cache prevents repeated queries for unknown IDs
11. Observability and metrics tracking
"""

import asyncio
import time
import unittest
import uuid
from unittest.mock import MagicMock, patch

import app.modules.vms.models  # register VMS models
from app.models import Asset, DirectionFinderProfile
from app.services.df_resolver import (
    DirectionFinderResolver,
    ResolvedDfAsset,
    df_resolver,
    resolve_df_asset_identity_async,
    resolve_df_asset_identity_sync,
    resolve_df_asset_name,
)


class TestDfResolverOptimization(unittest.TestCase):

    def setUp(self):
        df_resolver.clear()
        df_resolver.reset_metrics()

    def tearDown(self):
        df_resolver.clear()
        df_resolver.reset_metrics()

    def test_single_db_query_on_cache_miss_and_zero_on_hit(self):
        """First lookup executes exactly 1 DB query; subsequent lookups execute 0 DB queries."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()

        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()
        # Mock single query row return: (asset_id, name, network_node_id, profile_id)
        mock_row = (asset_id, "Guru1", "11", profile_id)
        mock_result = MagicMock()
        mock_result.first.return_value = mock_row
        mock_session.execute.return_value = mock_result

        # 1. First lookup (Cache MISS)
        res1 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res1.display_name, "Guru1")
        self.assertEqual(res1.network_node_id, "11")
        self.assertEqual(mock_session.execute.call_count, 1)

        metrics = resolver.get_metrics()
        self.assertEqual(metrics["misses"], 1)
        self.assertEqual(metrics["hits"], 0)
        self.assertEqual(metrics["db_queries"], 1)

        # 2. Second lookup with same technical ID (Cache HIT -> 0 DB queries)
        res2 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res2.display_name, "Guru1")
        self.assertEqual(mock_session.execute.call_count, 1)  # Still 1, no new DB query!

        metrics = resolver.get_metrics()
        self.assertEqual(metrics["hits"], 1)
        self.assertEqual(metrics["db_queries"], 1)

        # 3. Third lookup using operator-facing name "Guru1" (Dual-key HIT -> 0 DB queries)
        res3 = resolver.resolve_sync("Guru1", session=mock_session)
        self.assertEqual(res3.display_name, "Guru1")
        self.assertEqual(res3.network_node_id, "11")
        self.assertEqual(mock_session.execute.call_count, 1)  # Still 1!

        metrics = resolver.get_metrics()
        self.assertEqual(metrics["hits"], 2)
        self.assertEqual(metrics["db_queries"], 1)

    def test_concurrent_requests_coalesce_to_one_db_query(self):
        """100 concurrent async requests for the same system_id coalesce into exactly 1 DB query."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()
        query_count = 0

        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()

        async def fake_execute(stmt):
            nonlocal query_count
            query_count += 1
            # Simulate slight I/O latency
            await asyncio.sleep(0.02)
            mock_res = MagicMock()
            mock_res.first.return_value = (asset_id, "Guru1", "11", profile_id)
            return mock_res

        mock_session.execute = fake_execute

        async def run_100_concurrent():
            tasks = [resolver.resolve_async("11", db=mock_session) for _ in range(100)]
            results = await asyncio.gather(*tasks)
            return results

        results = asyncio.run(run_100_concurrent())

        # All 100 callers receive the exact same correct result
        self.assertEqual(len(results), 100)
        for r in results:
            self.assertEqual(r.display_name, "Guru1")
            self.assertEqual(r.network_node_id, "11")

        # Crucial requirement: EXACTLY 1 database query executed, NOT 100!
        self.assertEqual(query_count, 1)

    def test_concurrent_distinct_keys_execute_concurrently(self):
        """Concurrent requests for distinct keys ('11' and '12') resolve without blocking."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()
        executed_keys = []

        async def fake_execute(stmt):
            await asyncio.sleep(0.01)
            compiled = str(stmt.compile(compile_kwargs={"literal_binds": True}))
            mock_res = MagicMock()
            if "'11'" in compiled:
                executed_keys.append("11")
                mock_res.first.return_value = (uuid.uuid4(), "Guru1", "11", uuid.uuid4())
            else:
                executed_keys.append("12")
                mock_res.first.return_value = (uuid.uuid4(), "Guru2", "12", uuid.uuid4())
            return mock_res

        mock_session.execute = fake_execute

        async def run_distinct():
            t1 = resolver.resolve_async("11", db=mock_session)
            t2 = resolver.resolve_async("12", db=mock_session)
            return await asyncio.gather(t1, t2)

        r1, r2 = asyncio.run(run_distinct())
        self.assertEqual(r1.display_name, "Guru1")
        self.assertEqual(r2.display_name, "Guru2")
        self.assertIn("11", executed_keys)
        self.assertIn("12", executed_keys)

    def test_negative_caching_for_unknown_identifiers(self):
        """Unknown identifier '999' is negatively cached to prevent slamming the database."""
        resolver = DirectionFinderResolver(negative_ttl_seconds=30)
        mock_session = MagicMock()

        mock_res = MagicMock()
        mock_res.first.return_value = None
        mock_session.execute.return_value = mock_res

        # First lookup: MISS -> query DB -> negatively cache
        res1 = resolver.resolve_sync("999", session=mock_session)
        self.assertEqual(res1.display_name, "999")
        self.assertFalse(res1.is_found)
        self.assertEqual(mock_session.execute.call_count, 1)

        # Second lookup: NEGATIVE HIT -> 0 DB queries!
        res2 = resolver.resolve_sync("999", session=mock_session)
        self.assertEqual(res2.display_name, "999")
        self.assertFalse(res2.is_found)
        self.assertEqual(mock_session.execute.call_count, 1)  # Still 1!

        metrics = resolver.get_metrics()
        self.assertEqual(metrics["negative_hits"], 1)

    def test_cache_invalidation(self):
        """Invalidating cache forces reload on subsequent query."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()

        aid = uuid.uuid4()
        pid = uuid.uuid4()
        mock_res = MagicMock()
        mock_res.first.return_value = (aid, "Guru1", "11", pid)
        mock_session.execute.return_value = mock_res

        res1 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res1.display_name, "Guru1")
        self.assertEqual(mock_session.execute.call_count, 1)

        # Admin updates asset: Guru1 -> GuruX
        mock_res.first.return_value = (aid, "GuruX", "11", pid)
        resolver.invalidate_asset(asset_id=aid, name="Guru1", network_node_id="11")

        # Next query must trigger a DB query and return GuruX
        res2 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res2.display_name, "GuruX")
        self.assertEqual(mock_session.execute.call_count, 2)

    def test_ttl_expiration(self):
        """Expired cache entries trigger reload."""
        resolver = DirectionFinderResolver(ttl_seconds=1)  # 1 second TTL
        mock_session = MagicMock()

        aid = uuid.uuid4()
        pid = uuid.uuid4()
        mock_res = MagicMock()
        mock_res.first.return_value = (aid, "Guru1", "11", pid)
        mock_session.execute.return_value = mock_res

        res1 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res1.display_name, "Guru1")
        self.assertEqual(mock_session.execute.call_count, 1)

        # Artificially expire the cache entry
        with resolver._cache_lock:
            for entry in resolver._cache.values():
                entry.expires_at = time.monotonic() - 1

        # Now lookup triggers reload
        res2 = resolver.resolve_sync("11", session=mock_session)
        self.assertEqual(res2.display_name, "Guru1")
        self.assertEqual(mock_session.execute.call_count, 2)

    def test_backward_compatible_tuple_helpers(self):
        """resolve_df_asset_identity_sync returns tuple (canonical_id, technical_id)."""
        df_resolver.clear()
        mock_session = MagicMock()
        mock_res = MagicMock()
        mock_res.first.return_value = (uuid.uuid4(), "Guru1", "11", uuid.uuid4())
        mock_session.execute.return_value = mock_res

        canonical_id, technical_id = resolve_df_asset_identity_sync("11", session=mock_session)
        self.assertEqual(canonical_id, "Guru1")
        self.assertEqual(technical_id, "11")

        name = resolve_df_asset_name("11")
        self.assertEqual(name, "Guru1")


    def test_coordinate_resolution_and_caching(self):
        """Resolver retrieves and caches Asset latitude and longitude."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()

        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()
        # Row with latitude and longitude: (asset_id, name, network_node_id, profile_id, lat, lon)
        mock_row = (asset_id, "DF-Site1", "1001", profile_id, 12.7637232, 77.8653048)
        mock_result = MagicMock()
        mock_result.first.return_value = mock_row
        mock_session.execute.return_value = mock_result

        # 1. First lookup (Cache MISS)
        res1 = resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res1.display_name, "DF-Site1")
        self.assertEqual(res1.network_node_id, "1001")
        self.assertEqual(res1.latitude, 12.7637232)
        self.assertEqual(res1.longitude, 77.8653048)
        self.assertEqual(mock_session.execute.call_count, 1)

        # 2. Second lookup (Cache HIT -> 0 DB queries)
        res2 = resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res2.latitude, 12.7637232)
        self.assertEqual(res2.longitude, 77.8653048)
        self.assertEqual(mock_session.execute.call_count, 1)

        # 3. Extended tuple helper
        display_name, tech_id, lat, lon = res2.as_extended_tuple()
        self.assertEqual(display_name, "DF-Site1")
        self.assertEqual(tech_id, "1001")
        self.assertEqual(lat, 12.7637232)
        self.assertEqual(lon, 77.8653048)

    def test_coordinate_invalidation_upon_asset_update(self):
        """When an Asset location is updated, invalidate_asset clears cached coordinates and next lookup fetches updated coordinates."""
        resolver = DirectionFinderResolver(ttl_seconds=300)
        mock_session = MagicMock()

        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()

        # First location
        mock_row1 = (asset_id, "DF-Site1", "1001", profile_id, 12.7637232, 77.8653048)
        # Updated location
        mock_row2 = (asset_id, "DF-Site1", "1001", profile_id, 12.8000000, 77.9000000)

        mock_result = MagicMock()
        mock_result.first.side_effect = [mock_row1, mock_row2]
        mock_session.execute.return_value = mock_result

        res1 = resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res1.latitude, 12.7637232)
        self.assertEqual(res1.longitude, 77.8653048)

        # Invalidate as called in asset_service.py update_asset
        resolver.invalidate_asset(asset_id=asset_id, name="DF-Site1")

        # Next signal automatically resolves new coordinates
        res2 = resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res2.latitude, 12.8000000)
        self.assertEqual(res2.longitude, 77.9000000)
        self.assertEqual(mock_session.execute.call_count, 2)


if __name__ == "__main__":
    unittest.main()

