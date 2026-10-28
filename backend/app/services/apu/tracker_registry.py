
from threading import Lock

from app.services.apu.df_tracker import DFApuTracker

_trackers: dict[str, DFApuTracker] = {}
_lock = Lock()


def get_apu_tracker(apu_id: str) -> DFApuTracker:
    """Return the tracker associated with a specific APU."""
    apu_id = str(apu_id).strip()

    if not apu_id:
        raise ValueError("apu_id cannot be empty")

    with _lock:
        if apu_id not in _trackers:
            _trackers[apu_id] = DFApuTracker(apu_id=apu_id)

        return _trackers[apu_id]


def list_apu_trackers() -> dict[str, DFApuTracker]:
    with _lock:
        return dict(_trackers)
