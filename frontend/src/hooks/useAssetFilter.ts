import { useState, useMemo, useEffect } from 'react';

function getDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;

  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function useAssetFilter(assets: any[], showOnlyDirectionFinders: boolean) {
  const [searchText, setSearchText] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [onlyLocatedAssets, setOnlyLocatedAssets] = useState(false);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radius, setRadius] = useState("");

  const [filtersInitialized, setFiltersInitialized] = useState(false);

  useEffect(() => {
    if (!filtersInitialized && assets && assets.length > 0) {
      const allTypes = [...new Set(assets.map((a) => (a.type ?? "").trim().toUpperCase()).filter(Boolean))];
      const allStatuses = [...new Set(assets.map((a) => (a.status ?? "").trim().toUpperCase()).filter(Boolean))];
      
      setSelectedTypes(allTypes as string[]);
      setSelectedStatuses(allStatuses as string[]);
      setFiltersInitialized(true);
    }
  }, [filtersInitialized, assets]);

  const filteredAssets = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();
    const lat = Number(latitude);
    const lng = Number(longitude);
    const searchRadius = Number(radius);

    return (assets ?? [])
      .filter((asset) => {
        const assetType = (asset.type ?? "").trim().toUpperCase();
        const assetStatus = (asset.status ?? "").trim().toUpperCase();

        if (showOnlyDirectionFinders && assetType !== "DIRECTION_FINDER") {
          return false;
        }

        if (keyword) {
          const matchesSearch =
            (asset.name ?? "").toLowerCase().includes(keyword) ||
            assetType.toLowerCase().includes(keyword) ||
            assetStatus.toLowerCase().includes(keyword);

          if (!matchesSearch) {
            return false;
          }
        }

        if (filtersInitialized && !selectedTypes.includes(assetType)) {
          return false;
        }

        if (filtersInitialized && !selectedStatuses.includes(assetStatus)) {
          return false;
        }

        const hasLocation = asset.latitude != null && asset.longitude != null;

        if (onlyLocatedAssets && !hasLocation) {
          return false;
        }

        if (latitude && longitude && radius && hasLocation) {
          const distance = getDistanceKm(
            lat,
            lng,
            Number(asset.latitude),
            Number(asset.longitude)
          );

          if (distance > searchRadius) {
            return false;
          }
        }

        return true;
      })
      .map((asset) => ({
        ...asset,
        distance:
          latitude && longitude && asset.latitude != null && asset.longitude != null
            ? getDistanceKm(lat, lng, Number(asset.latitude), Number(asset.longitude))
            : Number.MAX_VALUE,
      }))
      .sort((a, b) => a.distance - b.distance);
  }, [
    assets,
    searchText,
    selectedTypes,
    selectedStatuses,
    onlyLocatedAssets,
    showOnlyDirectionFinders,
    latitude,
    longitude,
    radius,
  ]);

  return {
    filteredAssets,
    searchText, setSearchText,
    selectedTypes, setSelectedTypes,
    selectedStatuses, setSelectedStatuses,
    onlyLocatedAssets, setOnlyLocatedAssets,
    latitude, setLatitude,
    longitude, setLongitude,
    radius, setRadius,
  };
}
