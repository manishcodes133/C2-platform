import { useState, useEffect, useCallback, useMemo } from "react";
import { pidsMapConfig, type MapConfigSummary } from "../api";

export function useZoneConfiguration(assetIds: string[]) {
  const [config, setConfig] = useState<MapConfigSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Stable key so the callback doesn't re-create on every render
  const assetKey = useMemo(() => JSON.stringify(assetIds), [assetIds]);

  const fetchConfig = useCallback(async () => {
    const ids: string[] = JSON.parse(assetKey);
    if (ids.length === 0) {
        setConfig(null);
        setIsLoading(false);
        return;
    }
    
    setIsLoading(true);
    try {
      const response = await pidsMapConfig(ids);
      setConfig(response.data);
      setError(null);
    } catch (err: any) {
      setError(err);
      setConfig(null);
    } finally {
      setIsLoading(false);
    }
  }, [assetKey]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  return { config, isLoading, error, refresh: fetchConfig };
}
