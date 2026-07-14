import { useCallback, useState } from "react";
import type { SignalFilters } from "../types/signalAnalyzer.types";
import { LOCATION_OPTIONS } from "../constants/filterOptions";

function getDateTimeLocalString(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}


const createDefaultFilters = (): SignalFilters => {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 1000 * 60 * 60);

  return {
    minFrequencyMhz: 0.1,
    maxFrequencyMhz: 3000,
    bands: ["VHF", "UHF", "HF"],
    signalTypes: [
      "Known",
      "Unknown",
      "Drone Signals",
      "PMR Radios",
      "TETRA",
      "LoRa / LoRaWAN",
      "HF Communication",
      "Others",
    ],
    startTime: getDateTimeLocalString(oneHourAgo),
    endTime: getDateTimeLocalString(now),
    signalStrength: -60,
    modulation: "All",
    location: LOCATION_OPTIONS[0],
  };
};

export default function useSignalFilters() {
  const [filters, setFilters] = useState<SignalFilters>(createDefaultFilters);
  const [appliedFilters, setAppliedFilters] = useState<SignalFilters>(filters);

  const resetFilters = useCallback(() => {
    const defaults = createDefaultFilters();
    setFilters(defaults);
    setAppliedFilters(defaults);
  }, []);

  const applyFilters = useCallback(() => {
    setAppliedFilters(filters);
    console.log("Signal Analyzer filters applied", filters);
  }, [filters]);

  const setFrequencyRange = useCallback((minFrequencyMhz: number, maxFrequencyMhz: number) => {
    setFilters((prev) => {
      const next = { ...prev, minFrequencyMhz, maxFrequencyMhz };
      setAppliedFilters(next);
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
      const hasBand = prev.bands.includes(band);
      return {
        ...prev,
        bands: hasBand
          ? prev.bands.filter((item) => item !== band)
          : [...prev.bands, band],
      };
    });
  }, []);

  const toggleSignalType = useCallback((signalType: string) => {
    setFilters((prev) => {
      const hasType = prev.signalTypes.includes(signalType);
      return {
        ...prev,
        signalTypes: hasType
          ? prev.signalTypes.filter((item) => item !== signalType)
          : [...prev.signalTypes, signalType],
      };
    });
  }, []);

  return {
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
