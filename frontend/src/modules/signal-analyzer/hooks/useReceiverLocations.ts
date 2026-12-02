import { create } from "zustand";
import { getReceiverLocations, type ReceiverLocation } from "../../../services/receiverLocationService";
import { eligibleReceivers } from "../receiverRecords";

type State = {
  /** The one receiver dataset shared by the Receiver Locations map and the Location List (receivers with a valid position). */
  locations: ReceiverLocation[];
  /** True only while the first response is pending; later refreshes keep showing the current data. */
  loading: boolean;
  /** Set when the latest refresh failed. Existing locations are then the last data actually received. */
  error: string | null;
  /** Whether a response has been applied since the store was created or last cleared. */
  loaded: boolean;
  selectedId: string | null;
  focusLocation: { center: [number, number]; zoom?: number } | null;
  /** `fresh` starts a new request instead of joining one already in flight (use after a change event). */
  fetch: (minMhz?: number, maxMhz?: number, fresh?: boolean) => Promise<void>;
  /** Empty the dataset (for example when no bands are selected) and discard any response still in flight. */
  clear: () => void;
  select: (id: string | null) => void;
  focusOn: (lat: number, lng: number, zoom?: number) => void;
};

// Only the newest request may update the store, so a slow older response can never overwrite newer data.
let latestRequest = 0;
let inFlight: { key: string; promise: Promise<void> } | null = null;

export const useReceiverLocations = create<State>()((set, get) => ({
  locations: [],
  loading: false,
  error: null,
  loaded: false,
  selectedId: null,
  focusLocation: null,
  fetch: (minMhz?: number, maxMhz?: number, fresh = false) => {
    const min_hz = minMhz !== undefined && Number.isFinite(minMhz) ? minMhz * 1e6 : undefined;
    const max_hz = maxMhz !== undefined && Number.isFinite(maxMhz) ? maxMhz * 1e6 : undefined;
    const key = `${min_hz ?? ""}:${max_hz ?? ""}`;
    // Callers asking for the same data at the same moment share one request, unless a change was just
    // announced: then the running request may predate it, so a new one replaces it.
    if (!fresh && inFlight && inFlight.key === key) return inFlight.promise;
    const request = ++latestRequest;
    if (!get().loaded) set({ loading: true });
    const entry: { key: string; promise: Promise<void> } = { key, promise: Promise.resolve() };
    entry.promise = (async () => {
      try {
        const data = await getReceiverLocations(min_hz, max_hz);
        if (request !== latestRequest) return;
        const locations = eligibleReceivers(data);
        const selectedId = get().selectedId;
        set({
          locations,
          loading: false,
          error: null,
          loaded: true,
          selectedId: selectedId && locations.some(location => location.id === selectedId) ? selectedId : null,
        });
      } catch (err: any) {
        if (request !== latestRequest) return;
        set({ error: String(err?.message ?? err), loading: false });
      } finally {
        if (inFlight === entry) inFlight = null;
      }
    })();
    inFlight = entry;
    return entry.promise;
  },
  clear: () => {
    latestRequest += 1;
    inFlight = null;
    // Not "loaded": the next real fetch shows the loading state again instead of an empty list.
    set({ locations: [], loading: false, error: null, loaded: false, selectedId: null });
  },
  select: (id: string | null) => set({ selectedId: id }),
  focusOn: (lat: number, lng: number, zoom?: number) => set({ focusLocation: { center: [lat, lng], zoom } }),
}));

export default useReceiverLocations;
