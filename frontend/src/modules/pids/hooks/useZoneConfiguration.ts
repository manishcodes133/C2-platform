import { useState, useEffect, useCallback } from "react";
import { pidsMapConfig, type MapConfigSummary } from "../api";

export function useZoneConfiguration() {
  const [config, setConfig] = useState<MapConfigSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await pidsMapConfig();
      setConfig(response.data);
      setError(null);
    } catch (err: any) {
      setError(err);
      setConfig(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  return { config, isLoading, error, refresh: fetchConfig };
}
