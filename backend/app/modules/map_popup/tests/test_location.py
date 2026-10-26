"""Location fallback: alert -> asset -> gateway -> site/building -> unknown."""

import asyncio
import unittest

from app.modules.map_popup.services.location import resolve_location


class FakeLookups:
    def __init__(self, asset=None, gateway=None, door=None, building=None):
        self._asset, self._gateway, self._door, self._building = asset, gateway, door, building
        self.calls = []

    async def asset_point(self, asset_id):
        self.calls.append("asset")
        return self._asset

    async def gateway_point(self, site_id, gateway_id):
        self.calls.append("gateway")
        return self._gateway

    async def door_context(self, door_id):
        self.calls.append("door")
        return self._door

    async def building_point(self, *, building_id, site_code):
        self.calls.append("building")
        return self._building


def run(coro):
    return asyncio.run(coro)


class TestResolveLocation(unittest.TestCase):
    def test_alert_coordinates_win(self):
        loc = run(resolve_location(FakeLookups(asset=(1.0, 1.0)), lat=12.9, lon=77.6, asset_id="a"))
        self.assertEqual((loc.lat, loc.lon, loc.source, loc.known), (12.9, 77.6, "alert", True))

    def test_falls_back_to_asset(self):
        lookups = FakeLookups(asset=(10.0, 20.0))
        loc = run(resolve_location(lookups, asset_id="a"))
        self.assertEqual((loc.lat, loc.lon, loc.source), (10.0, 20.0, "asset"))

    def test_falls_back_to_gateway(self):
        loc = run(resolve_location(FakeLookups(gateway=(11.0, 21.0)), other={"gateway_id": "gw1", "site_id": "s1"}))
        self.assertEqual((loc.lat, loc.lon, loc.source), (11.0, 21.0, "gateway"))

    def test_falls_back_to_building_via_site(self):
        loc = run(resolve_location(FakeLookups(building=(12.0, 22.0)), other={"site_id": "BLD-01"}))
        self.assertEqual((loc.lat, loc.lon, loc.source), (12.0, 22.0, "building"))

    def test_door_supplies_building_floor_and_point(self):
        door = {"building_id": "B1", "floor_id": "F1", "point": (13.0, 23.0)}
        loc = run(resolve_location(FakeLookups(door=door), other={"door_id": "d1"}))
        self.assertEqual((loc.building_id, loc.floor_id, loc.source, loc.lat), ("B1", "F1", "building", 13.0))

    def test_door_context_kept_even_when_alert_has_coordinates(self):
        door = {"building_id": "B1", "floor_id": "F1", "point": None}
        loc = run(resolve_location(FakeLookups(door=door), lat=1.0, lon=2.0, other={"door_id": "d1"}))
        self.assertEqual((loc.source, loc.building_id, loc.floor_id), ("alert", "B1", "F1"))

    def test_unresolvable_is_location_unknown(self):
        # Flood light / electric fence today: no coordinates, nothing to look up.
        loc = run(resolve_location(FakeLookups(), asset_id="a", other={"gateway_id": "gw", "site_id": "s"}))
        self.assertFalse(loc.known)
        self.assertIsNone(loc.source)
        self.assertIsNone(loc.lat)

    def test_out_of_range_coordinates_are_ignored(self):
        loc = run(resolve_location(FakeLookups(asset=(5.0, 6.0)), lat=999, lon=77.0, asset_id="a"))
        self.assertEqual(loc.source, "asset")

    def test_missing_other_is_safe(self):
        self.assertFalse(run(resolve_location(FakeLookups(), other=None)).known)


if __name__ == "__main__":
    unittest.main()
