"""Nearest-camera ranking: tier order, radius, offline fallback, caps."""

import unittest

from app.modules.map_popup.services.nearest import CameraCandidate, Origin, rank_cameras

# ~0.0009 deg of latitude ≈ 100 m.
LAT, LON = 12.9000, 77.6000


def cam(cid, dlat_m=0, status="online", building=None, floor=None, selected=True, has_coords=True):
    return CameraCandidate(
        id=cid,
        name=f"cam-{cid}",
        status=status,
        lat=LAT + dlat_m * 0.000009 if has_coords else None,
        lon=LON if has_coords else None,
        building_id=building,
        floor_id=floor,
        is_selected=selected,
    )


def ids(ranked):
    return [r.camera.id for r in ranked]


class TestOrdering(unittest.TestCase):
    def test_floor_beats_building_beats_distance(self):
        origin = Origin(LAT, LON, building_id="B1", floor_id="F1")
        cameras = [
            cam("near", 10),                                  # closest, no building info
            cam("bld", 150, building="B1", floor="F2"),       # same building, other floor
            cam("floor", 400, building="B1", floor="F1"),     # same floor, far away
        ]
        ranked = rank_cameras(origin, cameras, radius_m=200, max_results=3)
        self.assertEqual(ids(ranked), ["floor", "bld", "near"])
        self.assertEqual([r.match for r in ranked], ["floor", "building", "distance"])

    def test_distance_orders_within_a_tier(self):
        origin = Origin(LAT, LON)
        ranked = rank_cameras(origin, [cam("b", 120), cam("a", 30), cam("c", 90)], 200, 3)
        self.assertEqual(ids(ranked), ["a", "c", "b"])

    def test_result_carries_distance_and_status(self):
        ranked = rank_cameras(Origin(LAT, LON), [cam("a", 100)], 200, 2)
        d = ranked[0].to_dict()
        self.assertAlmostEqual(d["distance_m"], 100, delta=2)
        self.assertEqual(d["status"], "online")
        self.assertEqual(d["camera_id"], "a")
        self.assertNotIn("stream_url", d)


class TestRadiusAndCaps(unittest.TestCase):
    def test_radius_limit(self):
        ranked = rank_cameras(Origin(LAT, LON), [cam("in", 150), cam("out", 250)], 200, 5)
        self.assertEqual(ids(ranked), ["in"])

    def test_no_camera_returns_empty_list(self):
        self.assertEqual(rank_cameras(Origin(LAT, LON), [cam("far", 5000)], 200, 2), [])
        self.assertEqual(rank_cameras(Origin(LAT, LON), [], 200, 2), [])

    def test_max_results_cap(self):
        cams = [cam(str(i), 10 * (i + 1)) for i in range(6)]
        self.assertEqual(len(rank_cameras(Origin(LAT, LON), cams, 200, 2)), 2)

    def test_building_match_ignores_radius(self):
        origin = Origin(None, None, building_id="B1")
        ranked = rank_cameras(origin, [cam("indoor", 9000, building="B1")], 200, 2)
        self.assertEqual(ids(ranked), ["indoor"])

    def test_camera_without_coords_only_matches_by_floor_or_building(self):
        origin = Origin(LAT, LON, building_id="B1")
        ranked = rank_cameras(origin, [cam("nocoord", has_coords=False), cam("nocoord-b", has_coords=False, building="B1")], 200, 2)
        self.assertEqual(ids(ranked), ["nocoord-b"])
        self.assertIsNone(ranked[0].distance_m)


class TestUnavailableCameras(unittest.TestCase):
    def test_offline_camera_falls_back_to_next(self):
        cams = [cam("offline", 10, status="offline"), cam("ok", 80), cam("ok2", 120)]
        self.assertEqual(ids(rank_cameras(Origin(LAT, LON), cams, 200, 2)), ["ok", "ok2"])

    def test_disabled_error_and_deselected_are_skipped(self):
        cams = [
            cam("err", 10, status="error"),
            cam("off", 20, status="inactive"),
            cam("desel", 30, selected=False),
            cam("ok", 90),
        ]
        self.assertEqual(ids(rank_cameras(Origin(LAT, LON), cams, 200, 2)), ["ok"])

    def test_offline_same_floor_camera_falls_back_to_building(self):
        origin = Origin(LAT, LON, building_id="B1", floor_id="F1")
        cams = [cam("f-off", 5, status="offline", building="B1", floor="F1"), cam("bld", 50, building="B1", floor="F2")]
        self.assertEqual(ids(rank_cameras(origin, cams, 200, 2)), ["bld"])

    def test_all_offline_returns_empty(self):
        self.assertEqual(rank_cameras(Origin(LAT, LON), [cam("a", 10, status="offline")], 200, 2), [])


if __name__ == "__main__":
    unittest.main()
