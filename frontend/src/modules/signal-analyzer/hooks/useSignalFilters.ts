import { useCallback, useState } from "react";
import type { SignalFilters } from "../types/signalAnalyzer.types";
import { LOCATION_OPTIONS } from "../constants/filterOptions";
import { localDateTime } from "../filterTime";



const getBandsForRange = (min: number, max: number): string[] => {
  const bands: string[] = [];
  if (min < 30 && max > 3) bands.push("HF");
  if (min < 300 && max > 30) bands.push("VHF");
  if (min < 3000 && max > 300) bands.push("UHF");
  return bands;
};

const getRangeForBands = (bands: string[]): { min: number; max: number } => {
  let min = Infinity;
  let max = -Infinity;
  if (bands.includes("HF")) {
    min = Math.min(min, 3);
    max = Math.max(max, 30);
  }
  if (bands.includes("VHF")) {
    min = Math.min(min, 30);
    max = Math.max(max, 300);
  }
  if (bands.includes("UHF")) {
    min = Math.min(min, 300);
    max = Math.max(max, 3000);
  }
  if (min === Infinity) return { min: 3, max: 3000 };
  return { min, max };
};

const DEFAULT_PROTOCOLS = [
  "AM",
  "FM",
  "TETRA",
  "DMR",
  "Cellular",
  "LoRa",
  "Aeronautical",
  "Digital",
  "Unknown",
];

const createDefaultFilters = (): SignalFilters => {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 1000 * 60 * 60);

  return {
    minFrequencyMhz: 3,
    maxFrequencyMhz: 3000,
    bands: ["HF", "VHF", "UHF"],
    signalTypes: [...DEFAULT_PROTOCOLS],
    protocols: [...DEFAULT_PROTOCOLS],
    startTime: localDateTime(oneHourAgo),
    endTime: "",
    signalStrength: -120,
    modulation: "All",
    location: LOCATION_OPTIONS[0],
  };
};

export default function useSignalFilters() {
  const [filters, setFilters] = useState<SignalFilters>(createDefaultFilters);
  const [appliedFilters, setAppliedFilters] = useState<SignalFilters>(filters);
  const [filterError, setFilterError] = useState<string | null>(null);

  const resetFilters = useCallback(() => {
    const defaults = createDefaultFilters();
    setFilters(defaults);
    setAppliedFilters(defaults);
    setFilterError(null);
  }, []);

  const applyFilters = useCallback(() => {
    if (filters.minFrequencyMhz >= filters.maxFrequencyMhz ||
        (filters.startTime && filters.endTime && new Date(filters.startTime) > new Date(filters.endTime))) {
      setFilterError("The start of each range must be before its end.");
      return;
    }
    setFilterError(null);
    setAppliedFilters(filters);
    console.log("Signal Analyzer filters applied", filters);
  }, [filters]);

  const setFrequencyRange = useCallback((minFrequencyMhz: number, maxFrequencyMhz: number) => {
    setFilters((prev) => {
      const nextBands = getBandsForRange(minFrequencyMhz, maxFrequencyMhz);
      const next = {
        ...prev,
        minFrequencyMhz,
        maxFrequencyMhz,
        bands: nextBands,
      };
      return next;
    });
  }, []);

  const setSignalStrength = useCallback((signalStrength: number) => {
    setFilters((prev) => ({ ...prev, signalStrength }));
  }, []);

  const setStartTime = useCallback((startTime: string) => {
    setFilters((prev) => ({ ...prev, startTime }));
  }, []);

  const setEndTime = useCallback((endTime: string) => {
    setFilters((prev) => ({ ...prev, endTime }));
  }, []);

  const setModulation = useCallback((modulation: string) => {
    setFilters((prev) => ({ ...prev, modulation }));
  }, []);

  const setLocation = useCallback((location: string) => {
    setFilters((prev) => ({ ...prev, location }));
  }, []);

  const toggleBand = useCallback((band: string) => {
    setFilters((prev) => {
      const nextBands = prev.bands.includes(band)
        ? prev.bands.filter((item) => item !== band)
        : [...prev.bands, band];

      let min = prev.minFrequencyMhz;
      let max = prev.maxFrequencyMhz;
      if (nextBands.length > 0) {
        const newRange = getRangeForBands(nextBands);
        min = newRange.min;
        max = newRange.max;
      }

      const next = {
        ...prev,
        bands: nextBands,
        minFrequencyMhz: min,
        maxFrequencyMhz: max,
      };
      return next;
    });
  }, []);

  const toggleSignalType = useCallback((signalType: string) => {
    setFilters((prev) => {
      const currentList = prev.protocols || prev.signalTypes;
      const hasType = currentList.includes(signalType);
      const nextList = hasType
        ? currentList.filter((item) => item !== signalType)
        : [...currentList, signalType];
      return {
        ...prev,
        signalTypes: nextList,
        protocols: nextList,
      };
    });
  }, []);

  return {
    filterError,
    clearFilters: () => {
      const cleared = { ...createDefaultFilters(), bands: [], signalTypes: [], protocols: [], startTime: "", endTime: "" };
      setFilters(cleared);
      setAppliedFilters(cleared);
      setFilterError(null);
    },
    filters,
    appliedFilters,
    setFrequencyRange,
    setSignalStrength,
    setStartTime,
    setEndTime,
    setModulation,
    setLocation,
    toggleBand,
    toggleSignalType,
    applyFilters,
    resetFilters,
  };
}
