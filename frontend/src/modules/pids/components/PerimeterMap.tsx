/**
 * Perimeter Map — react-leaflet powered map used inside the Overview tab.
 * Pins are colour-coded by device status; devices with active alarms pulse.
 * The map centers/zooms to the device set on mount and whenever a
 * `focusedDeviceId` becomes available (e.g. after clicking an alarm).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import L, { LatLngExpression } from "leaflet";
import {
  Marker,
  Popup,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

import MapView from "../../../components/MapView";

import type { PIDSDevice, PIDSAlarm } from "../api";
import { useZoneConfiguration } from "../hooks/useZoneConfiguration";
import ZoneRenderer from "./layers/ZoneRenderer";
import PointRenderer, { type MergedPointData } from "./layers/PointRenderer";
import ZoneLabelRenderer from "./layers/ZoneLabelRenderer";
import TopologyLegend from "./layers/TopologyLegend";
import TopologyDebugControl, { TopologyDebugOptions } from "./layers/TopologyDebugControl";
import AlarmRenderer from "./layers/AlarmRenderer";
import { matchAlarmToTopology, enrichAlarmWithTopologyCoords } from "../utils/alarmGisMatcher";
import type { AssetRecord } from "../../../api/assets";

import { usePIDSStore } from "../store/pidsStore";

const DEFAULT_CENTER: LatLngExpression = [28.6139, 77.209];
const DEFAULT_ZOOM = 13;

const BASEMAP =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";


function MapViewportController({
  config,
  assets,
  focusedAlarm,
  focusedPoint,
}: {
  config: any;
  assets?: AssetRecord[];
  focusedAlarm?: PIDSAlarm | null;
  focusedPoint?: MergedPointData | null;
}) {
  const map = useMap();
  const { mapResetTrigger } = usePIDSStore();

  useEffect(() => {
    // 1. Explicit user focus on selected alarm
    if (focusedAlarm && focusedAlarm.latitude != null && focusedAlarm.longitude != null) {
      const target: [number, number] = [focusedAlarm.latitude, focusedAlarm.longitude];
      if (map.getBounds().contains(L.latLng(target))) {
        map.panTo(target, { animate: true, duration: 0.25 });
      } else {
        map.flyTo(target, Math.max(map.getZoom(), 16), { animate: true, duration: 0.35 });
      }
      return;
    }

    // 2. Explicit user focus on clicked point
    if (focusedPoint && Number.isFinite(focusedPoint.latitude) && Number.isFinite(focusedPoint.longitude)) {
      const target: [number, number] = [focusedPoint.latitude, focusedPoint.longitude];
      if (map.getBounds().contains(L.latLng(target))) {
        map.panTo(target, { animate: true, duration: 0.25 });
      } else {
        map.flyTo(target, Math.max(map.getZoom(), 17), { animate: true, duration: 0.35 });
      }
      return;
    }

    // 3. Authoritative PIDS Zone Topology Fit
    const topologyPts: [number, number][] = [];
    if (config && config.meta && config.meta.is_active && Array.isArray(config.zones)) {
      config.zones.forEach((zone: any) => {
        if (Array.isArray(zone.paths)) {
          zone.paths.forEach((path: any) => {
            if (path.is_enabled && path.start_point && path.end_point) {
              const sLat = Number(path.start_point.latitude);
              const sLon = Number(path.start_point.longitude);
              const eLat = Number(path.end_point.latitude);
              const eLon = Number(path.end_point.longitude);
              if (Number.isFinite(sLat) && Number.isFinite(sLon)) {
                topologyPts.push([sLat, sLon]);
              }
              if (Number.isFinite(eLat) && Number.isFinite(eLon)) {
                topologyPts.push([eLat, eLon]);
              }
            }
          });
        }
      });
    }

    if (topologyPts.length > 0) {
      const bounds = L.latLngBounds(topologyPts);
      map.invalidateSize();
      map.fitBounds(bounds.pad(0.15), { animate: true, duration: 0.35 });
      return;
    }

    // 4. Fallback to PIDS Asset location if no zones exist
    if (assets && assets.length > 0) {
      const assetPts: [number, number][] = assets
        .filter(a => Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude)))
        .map(a => [Number(a.latitude), Number(a.longitude)]);
      if (assetPts.length > 0) {
        if (assetPts.length === 1) {
          map.setView(assetPts[0], 15, { animate: true });
        } else {
          map.fitBounds(L.latLngBounds(assetPts).pad(0.2), { animate: true });
        }
        return;
      }
    }

    // 5. Final fallback
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
  }, [config, assets, focusedAlarm, focusedPoint, map, mapResetTrigger]);

  return null;
}

interface Props {
  devices: PIDSDevice[];
  pidsAssets?: AssetRecord[];
  alarms?: PIDSAlarm[];
  alarmedDeviceIds: Set<string>;
  focusedDevice: PIDSDevice | null;
  onSelectDevice?: (id: string) => void;
}

export default function PerimeterMap({
  devices,
  pidsAssets = [],
  alarms = [],
  alarmedDeviceIds,
  focusedDevice,
  onSelectDevice,
}: Props) {
  const { alarmUI, setAlarmUI, mapResetTrigger } = usePIDSStore();

  const selectedPidsAssetIds = usePIDSStore((s) => s.selectedPidsAssetIds);
  const { config, isLoading: isConfigLoading } = useZoneConfiguration(selectedPidsAssetIds);

  const visiblePidsAssets = useMemo(() => {
    if (!pidsAssets || pidsAssets.length === 0) return [];
    if (!selectedPidsAssetIds || selectedPidsAssetIds.length === 0) {
      return pidsAssets.filter(a => a.latitude != null && a.longitude != null);
    }
    return pidsAssets.filter(
      a => selectedPidsAssetIds.includes(a.id) && a.latitude != null && a.longitude != null
    );
  }, [pidsAssets, selectedPidsAssetIds]);

  // Enrich alarms with interpolated GIS coordinates if native GPS is missing (e.g., FlexZone)
  const enrichedAlarms = useMemo(() => {
    return alarms.map(alarm => {
      const device = devices.find(d => d.id === alarm.device_id);
      return enrichAlarmWithTopologyCoords(alarm, config, device?.asset_id);
    });
  }, [alarms, config, devices]);

  // Find focused alarm strictly from active UI state
  const focusedAlarm = useMemo(() => {
    if (!alarmUI.focusedAlarmId) return null;
    return enrichedAlarms.find(a => a.id === alarmUI.focusedAlarmId) || null;
  }, [enrichedAlarms, alarmUI.focusedAlarmId]);

  // Topology Debug State
  const [debugOptions, setDebugOptions] = useState<TopologyDebugOptions>({
    showPoints: true,
    showLabels: true,
  });

  // Compute GIS match when an alarm is selected
  const gisMatch = useMemo(() => {
    if (focusedAlarm && config?.meta?.is_active) {
      const device = devices.find(
        (d) => d.id === focusedAlarm.device_id
      );

      const match = matchAlarmToTopology(
        focusedAlarm,
        config,
        device?.asset_id
      );

      return match;
    }

    return null;
  }, [focusedAlarm, config, devices]);

  const highlightedPathId = gisMatch?.path?.id || null;

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapView mapHeight="100%" assets={visiblePidsAssets} hideToolbar={true} disableSavedView={true} disableAutoCenter={true}>
        <MapViewportController
          config={config}
          assets={visiblePidsAssets}
          focusedAlarm={focusedAlarm}
          focusedPoint={alarmUI.focusedPoint}
        />

        {/* GIS Base Rendering for PIDS Perimeter */}
        {config && config.meta && config.meta.is_active && (
          <>
            <ZoneRenderer 
              config={config} 
              debugOptions={debugOptions} 
              highlightedPathId={highlightedPathId}
            />
           <PointRenderer
  config={config}
  debugOptions={debugOptions}
  onPointSelect={(point) => {
    if (alarmUI.focusedPoint?.id === point.id) {
      setAlarmUI({ focusedPoint: null });
    } else {
    const plainPoint = {
  id: point.id,
  latitude: point.latitude,
  longitude: point.longitude,
  altitude: point.altitude,

  pointNumbers: new Set(point.pointNumbers),

  zones: new Set(point.zones),

  pathNames: new Set(point.pathNames),

  connectedPathCount: point.connectedPathCount,
};

      setAlarmUI({
        focusedPoint: plainPoint,
        focusedAlarmId: null,
      });
    }
  }}
/>
            <ZoneLabelRenderer config={config} debugOptions={debugOptions} />
          </>
        )}

        <AlarmRenderer 
          alarms={enrichedAlarms}
          focusedAlarmId={alarmUI.focusedAlarmId}
          showAllAlarms={alarmUI.showAllAlarms}
          onAlarmSelect={(alarm) => {
            // Toggle Logic
            if (alarmUI.focusedAlarmId === alarm.id) {
              setAlarmUI({ focusedAlarmId: null });
            } else {
              setAlarmUI({ focusedAlarmId: alarm.id, focusedPoint: null });
            }
          }}
        />


      </MapView>



      {/* No Config Overlay */}
      {(!config || !config.meta || !config.meta.is_active) && !isConfigLoading && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "rgba(0,0,0,0.75)",
              padding: "12px 24px",
              borderRadius: 8,
              fontSize: 13,
              color: "#fff",
              letterSpacing: 0.5,
              fontWeight: 500,
              boxShadow: "0 4px 12px rgba(0,0,0,0.3)"
            }}
          >
            No Zone Configuration Uploaded
          </div>
        </div>
      )}

      {/* Validation & Topology Overlays (outside Leaflet map container) */}
      {config && config.meta && config.meta.is_active && (
        <>
          <TopologyDebugControl options={debugOptions} onChange={setDebugOptions} />
          <TopologyLegend config={config} />
        </>
      )}
    </div>
  );
}
