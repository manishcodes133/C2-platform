"""
Direction Finder Resolution Benchmark & Load Test
=================================================
Compares database query counts and resolution latency for 1,000 incoming DF events:
Stream distribution:
- 500 events with system_id = "11" (Guru1)
- 300 events with system_id = "12" (Guru2)
- 200 events with system_id = "13" (Guru3)

Measures:
- Before optimization (un-cached multi-query resolution)
- After optimization (cached single-query resolver)
"""

import sys
import time

sys.path.insert(0, ".")

import app.modules.vms.models  # register VMS models
from app.database_sync import SessionLocal
from app.models import Asset, DirectionFinderProfile
from app.services.df_resolver import DirectionFinderResolver


def legacy_unoptimized_resolution(system_id: str, session) -> tuple[str, str | None, int]:
    """
    Simulates the unoptimized resolution path:
    Query 1: Look up DirectionFinderProfile by network_node_id
    Query 2: Look up Asset by Asset.id
    Query 3: Secondary fallback lookup if needed
    Returns (canonical_name, technical_id, db_query_count)
    """
    raw_id = str(system_id).strip()
    query_count = 0

    # Query 1
    query_count += 1
    profile = (
        session.query(DirectionFinderProfile)
        .filter_by(network_node_id=raw_id)
        .first()
    )

    if profile and profile.asset_id:
        # Query 2
        query_count += 1
        asset = session.query(Asset).filter(Asset.id == profile.asset_id).first()
        if asset and asset.name:
            return (asset.name, profile.network_node_id or raw_id, query_count)

    # Query 3 fallback
    query_count += 1
    asset = session.query(Asset).filter(Asset.name == raw_id).first()
    if asset:
        query_count += 1
        profile = (
            session.query(DirectionFinderProfile)
            .filter(DirectionFinderProfile.asset_id == asset.id)
            .first()
        )
        node_id = profile.network_node_id if (profile and profile.network_node_id) else raw_id
        return (asset.name or raw_id, node_id, query_count)

    return (raw_id, raw_id, query_count)


def run_benchmark():
    session = SessionLocal()

    # Generate 1,000 incoming event stream
    events = (["11"] * 500) + (["12"] * 300) + (["13"] * 200)

    print("=" * 60)
    print(f"BENCHMARK: Processing {len(events)} Live DF Events against PostgreSQL")
    print("Event distribution: 500 x '11', 300 x '12', 200 x '13'")
    print("=" * 60)

    # 1. Unoptimized Legacy Run
    legacy_total_queries = 0
    start_legacy = time.perf_counter()
    for sid in events:
        _, _, q_count = legacy_unoptimized_resolution(sid, session)
        legacy_total_queries += q_count
    elapsed_legacy = (time.perf_counter() - start_legacy) * 1000

    print("\n[BEFORE OPTIMIZATION - Legacy Multi-Query Pipeline]")
    print(f"  Total Events Processed:   {len(events)}")
    print(f"  Total Database Queries:   {legacy_total_queries}")
    print(f"  Queries per Event:        {legacy_total_queries / len(events):.2f}")
    print(f"  Total Elapsed Time:       {elapsed_legacy:.2f} ms")
    print(f"  Average Latency / Event:  {elapsed_legacy / len(events):.4f} ms")

    # 2. Optimized Resolver Run (Cold Cache)
    resolver = DirectionFinderResolver(ttl_seconds=300)
    resolver.reset_metrics()

    start_opt = time.perf_counter()
    for sid in events:
        res = resolver.resolve_sync(sid, session=session)
    elapsed_opt = (time.perf_counter() - start_opt) * 1000
    metrics = resolver.get_metrics()

    print("\n[AFTER OPTIMIZATION - Production Cached Resolver]")
    print(f"  Total Events Processed:   {len(events)}")
    print(f"  Total Database Queries:   {metrics['db_queries']}")
    print(f"  Cache Hits:               {metrics['hits']}")
    print(f"  Cache Misses:             {metrics['misses']}")
    print(f"  Cache Hit Ratio:          {metrics['hit_ratio_percent']}%")
    print(f"  Total Elapsed Time:       {elapsed_opt:.2f} ms")
    print(f"  Average Latency / Event:  {elapsed_opt / len(events):.4f} ms")

    query_reduction = ((legacy_total_queries - metrics['db_queries']) / legacy_total_queries) * 100
    speedup = elapsed_legacy / elapsed_opt if elapsed_opt > 0 else float('inf')

    print("\n" + "=" * 60)
    print(f"RESULTS SUMMARY:")
    print(f"  Database Query Reduction: {legacy_total_queries} -> {metrics['db_queries']} ({query_reduction:.2f}% reduction)")
    print(f"  Throughput Speedup:       {speedup:.1f}x faster")
    print("=" * 60)

    session.close()


if __name__ == "__main__":
    run_benchmark()
