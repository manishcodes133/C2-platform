import { create } from "zustand";
import { getReceiverLocations, type ReceiverLocation } from "../../../services/receiverLocationService";

type State = {
  locations: ReceiverLocation[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  focusLocation: { center: [number, number]; zoom?: number } | null;
  fetch: () => Promise<void>;
  select: (id: string | null) => void;
  focusOn: (lat: number, lng: number, zoom?: number) => void;
};

export const useReceiverLocations = create<State>()((set, get) => ({
    locations: [],
    loading: false,
    error: null,
    selectedId: null,
    focusLocation: null,
    fetch: async () => {
      const current = get();
      if (current.loading) return;
      const isInitial = current.locations.length === 0;
      if (isInitial) {
        set({ loading: true, error: null });
      }
      try {
        const data = await getReceiverLocations();
        set({ locations: data, loading: false });
      } catch (err: any) {
        set({ error: String(err), loading: false });
      }
    },
    select: (id: string | null) => set({ selectedId: id }),
    focusOn: (lat: number, lng: number, zoom?: number) => set({ focusLocation: { center: [lat, lng], zoom } }),
  }));

export default useReceiverLocations;
