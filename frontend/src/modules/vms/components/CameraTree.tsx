/**
 * CameraTree Component — Enhanced for Command Center
 * ===================================================
 * Hierarchical camera tree with:
 * - No emoji — lucide icons only
 * - Recording status animated dot
 * - Alert count badge per camera
 * - Incident badge (red dot with count)
 * - Online/offline health colors
 * - Camera health derived from recording state
 */

import { useState, useMemo, useCallback } from 'react';
import {
  Search,
  ChevronRight,
  ChevronDown,
  Star,
  Circle,
  Server,
  HardDrive,
  Video,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import { useTheme } from '../../../context/ThemeContext';
import type { VMSCamera } from '../api';
import { useVmsStore } from '../store/vmsStore';

interface CameraGroup {
  id: string;
  name: string;
  location?: string;
}

interface ServerNode {
  id: string;
  name: string;
  type: 'management' | 'recording' | 'group';
  children?: ServerNode[];
  cameras?: VMSCamera[];
}

interface CameraTreeProps {
  cameras: VMSCamera[];
  groups: CameraGroup[];
  hierarchy?: Record<string, { name: string; cameras: VMSCamera[] }>;
  onSelectCamera: (camera: VMSCamera) => void;
  onDragCamera?: (camera: VMSCamera) => void;
  incidentCameraIds?: Set<string>;
  alertCountByCameraId?: Record<string, number>;
  incidentCountByCameraId?: Record<string, number>;
}

type FilterType = 'all' | 'online' | 'offline' | 'ptz' | 'favorites' | 'recording' | 'incidents';

export default function CameraTree({
  cameras = [],
  groups = [],
  hierarchy,
  onSelectCamera,
  onDragCamera,
  incidentCameraIds,
  alertCountByCameraId = {},
  incidentCountByCameraId = {},
}: CameraTreeProps) {
  const { theme } = useTheme();

  const safeCameras = cameras ?? [];
  const safeGroups = groups ?? [];

  const search = useVmsStore((s) => s.cameraSearch) ?? '';
  const setSearch = useVmsStore((s) => s.setCameraSearch);
  const favoriteIds = useVmsStore((s) => s.favoriteIds) ?? [];
  const toggleFavorite = useVmsStore((s) => s.toggleFavorite);

  const [filter, setFilter] = useState<FilterType>('all');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['root', 'Selected Cameras']));

  const toggleNode = useCallback((nodeId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  const filteredCameras = useMemo(() => {
    if (!safeCameras || safeCameras.length === 0) return [];
    const q = (search || '').toLowerCase().trim();

    return safeCameras.filter((c) => {
      if (!c) return false;

      if (q) {
        const matchesSearch =
          (c.name || '').toLowerCase().includes(q) ||
          (c.location || '').toLowerCase().includes(q) ||
          (c.id || '').toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      switch (filter) {
        case 'online': return c.status === 'online';
        case 'offline': return c.status === 'offline';
        case 'ptz': return c.is_ptz;
        case 'favorites': return favoriteIds.includes(c.id);
        case 'recording': return c.recording;
        case 'incidents': return incidentCameraIds?.has(c.id) ?? false;
        default: return true;
      }
    });
  }, [safeCameras, search, filter, favoriteIds, incidentCameraIds]);

  const treeData = useMemo((): ServerNode[] => {
    const groupMap = new Map<string, VMSCamera[]>();

    filteredCameras.forEach((camera) => {
      if (!camera) return;
      const groupId = camera.group_id || 'Selected Cameras';
      if (!groupMap.has(groupId)) {
        groupMap.set(groupId, []);
      }
      groupMap.get(groupId)!.push(camera);
    });

    return Array.from(groupMap.entries()).map(([groupId, groupCameras]) => {
      const group = safeGroups.find((g) => g?.id === groupId);
      return {
        id: groupId,
        name: group?.name || 'Selected Cameras',
        type: 'group' as const,
        cameras: groupCameras ?? [],
      };
    });
  }, [safeGroups, filteredCameras]);

  const counts = useMemo(() => {
    if (!safeCameras || safeCameras.length === 0) {
      return { all: 0, online: 0, offline: 0, ptz: 0, favorites: 0, recording: 0, incidents: 0 };
    }

    const online = safeCameras.filter((c) => c?.status === 'online').length;
    const ptz = safeCameras.filter((c) => c?.is_ptz).length;
    const favs = safeCameras.filter((c) => c && favoriteIds.includes(c.id)).length;
    const recording = safeCameras.filter((c) => c?.recording).length;
    const incidents = incidentCameraIds ? incidentCameraIds.size : 0;

    return {
      all: safeCameras.length,
      online,
      offline: safeCameras.length - online,
      ptz,
      favorites: favs,
      recording,
      incidents,
    };
  }, [safeCameras, favoriteIds, incidentCameraIds]);

  const totalAlerts = Object.values(alertCountByCameraId).reduce((a, b) => a + b, 0);

  return (
    <div
      style={{
        width: 260,
        background: theme.colors.surface,
        borderRight: `1px solid ${theme.colors.border}`,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        {/* Title row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: theme.colors.textMuted,
              letterSpacing: 1.2,
            }}
          >
            CAMERAS
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: '#00FF9C', fontWeight: 600 }}>
              {counts.online} ON
            </span>
            <span style={{ fontSize: 10, color: '#FF3B3B', fontWeight: 600 }}>
              {counts.offline} OFF
            </span>
          </div>
        </div>

        {/* Summary pills */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            marginBottom: 10,
          }}
        >
          {counts.incidents > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 7px',
                borderRadius: 4,
                background: 'rgba(255,59,59,0.12)',
                border: '1px solid rgba(255,59,59,0.3)',
              }}
            >
              <ShieldAlert size={9} color="#FF3B3B" />
              <span style={{ fontSize: 9, color: '#FF3B3B', fontWeight: 700 }}>
                {counts.incidents} INC
              </span>
            </div>
          )}
          {totalAlerts > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 7px',
                borderRadius: 4,
                background: 'rgba(255,176,32,0.12)',
                border: '1px solid rgba(255,176,32,0.3)',
              }}
            >
              <AlertTriangle size={9} color="#FFB020" />
              <span style={{ fontSize: 9, color: '#FFB020', fontWeight: 700 }}>
                {totalAlerts} ALR
              </span>
            </div>
          )}
          {counts.recording > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 7px',
                borderRadius: 4,
                background: 'rgba(255,59,59,0.08)',
              }}
            >
              <Circle
                size={6}
                fill="#FF3B3B"
                color="#FF3B3B"
                style={{ animation: 'rec-blink 1.2s ease-in-out infinite' }}
              />
              <span style={{ fontSize: 9, color: '#FF3B3B', fontWeight: 700 }}>
                {counts.recording} REC
              </span>
            </div>
          )}
        </div>

        {/* Search */}
        <div style={{ position: 'relative', marginBottom: 8 }}>
          <Search
            size={13}
            style={{
              position: 'absolute',
              left: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              color: theme.colors.textMuted,
            }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cameras..."
            style={{
              width: '100%',
              padding: '6px 10px 6px 26px',
              borderRadius: 6,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 11,
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {/* Filter pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {[
            { key: 'all', label: `All (${counts.all})` },
            { key: 'online', label: `Online (${counts.online})` },
            { key: 'ptz', label: 'PTZ' },
            { key: 'favorites', label: 'Saved' },
            ...(counts.incidents > 0 ? [{ key: 'incidents', label: `INC (${counts.incidents})` }] : []),
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilter(key as FilterType)}
              style={{
                padding: '2px 7px',
                borderRadius: 4,
                fontSize: 9,
                fontWeight: 700,
                cursor: 'pointer',
                background: filter === key ? 'rgba(0,229,255,0.15)' : 'transparent',
                border: `1px solid ${filter === key ? '#00E5FF' : theme.colors.border}`,
                color: filter === key ? '#00E5FF' : theme.colors.textMuted,
                letterSpacing: 0.5,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tree */}
      <div className="vms-scroll" style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
        {treeData.map((node) => (
          <TreeNode
            key={node.id}
            node={node}
            level={0}
            expanded={expandedNodes.has(node.id)}
            onToggle={() => toggleNode(node.id)}
            onSelectCamera={onSelectCamera}
            onDragCamera={onDragCamera}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
            incidentCameraIds={incidentCameraIds}
            alertCountByCameraId={alertCountByCameraId}
            incidentCountByCameraId={incidentCountByCameraId}
            theme={theme}
          />
        ))}

        {treeData.length === 0 && (
          <div
            style={{
              padding: 24,
              textAlign: 'center',
              color: theme.colors.textMuted,
              fontSize: 11,
            }}
          >
            No cameras found
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tree node component ──────────────────────────────────────────────────────

function TreeNode({
  node,
  level,
  expanded,
  onToggle,
  onSelectCamera,
  onDragCamera,
  favoriteIds,
  toggleFavorite,
  incidentCameraIds,
  alertCountByCameraId,
  incidentCountByCameraId,
  theme,
}: {
  node: ServerNode;
  level: number;
  expanded: boolean;
  onToggle: () => void;
  onSelectCamera: (camera: VMSCamera) => void;
  onDragCamera?: (camera: VMSCamera) => void;
  favoriteIds: string[];
  toggleFavorite: (id: string) => void;
  incidentCameraIds?: Set<string>;
  alertCountByCameraId: Record<string, number>;
  incidentCountByCameraId: Record<string, number>;
  theme: any;
}) {
  const hasChildren = (node.cameras?.length ?? 0) > 0 || (node.children?.length ?? 0) > 0;
  const onlineCount = node.cameras?.filter((c) => c.status === 'online').length ?? 0;
  const totalCount = node.cameras?.length ?? 0;
  const hasIncident = node.cameras?.some((c) => incidentCameraIds?.has(c.id)) ?? false;
  const groupAlerts = node.cameras?.reduce((sum, c) => sum + (alertCountByCameraId[c.id] ?? 0), 0) ?? 0;
  const groupIncidents = node.cameras?.reduce((sum, c) => sum + (incidentCountByCameraId[c.id] ?? 0), 0) ?? 0;

  const NodeIcon = node.type === 'management' ? Server : node.type === 'recording' ? HardDrive : Server;

  return (
    <div>
      {/* Node header */}
      <div
        onClick={onToggle}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '7px 12px',
          paddingLeft: 12 + level * 16,
          cursor: 'pointer',
          borderBottom: `1px solid ${theme.colors.border}`,
          background: expanded ? 'rgba(0,229,255,0.03)' : 'transparent',
          transition: 'background 0.15s',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(0,229,255,0.05)')}
        onMouseLeave={(e) =>
          (e.currentTarget.style.background = expanded ? 'rgba(0,229,255,0.03)' : 'transparent')
        }
      >
        {hasChildren ? (
          expanded ? (
            <ChevronDown size={13} color={theme.colors.textMuted} />
          ) : (
            <ChevronRight size={13} color={theme.colors.textMuted} />
          )
        ) : (
          <div style={{ width: 13 }} />
        )}

        <NodeIcon size={13} color={hasIncident ? '#FF3B3B' : '#00E5FF'} />

        <span
          style={{
            flex: 1,
            fontSize: 11,
            fontWeight: 600,
            color: hasIncident ? '#FF5252' : theme.colors.textPrimary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {node.name}
        </span>

        {/* Group badges */}
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          {groupIncidents > 0 && (
            <div
              style={{
                minWidth: 14,
                height: 14,
                borderRadius: 7,
                background: '#FF3B3B',
                color: '#fff',
                fontSize: 8,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 3px',
              }}
            >
              {groupIncidents > 9 ? '9+' : groupIncidents}
            </div>
          )}
          {groupAlerts > 0 && (
            <div
              style={{
                minWidth: 14,
                height: 14,
                borderRadius: 7,
                background: '#FFB020',
                color: '#000',
                fontSize: 8,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 3px',
              }}
            >
              {groupAlerts > 9 ? '9+' : groupAlerts}
            </div>
          )}
          <span style={{ fontSize: 9, color: theme.colors.textMuted }}>
            {onlineCount}/{totalCount}
          </span>
        </div>
      </div>

      {/* Cameras */}
      {expanded &&
        node.cameras?.map((camera) => (
          <CameraItem
            key={camera.id}
            camera={camera}
            level={level + 1}
            isFavorite={favoriteIds.includes(camera.id)}
            hasActiveIncident={incidentCameraIds?.has(camera.id)}
            alertCount={alertCountByCameraId[camera.id] ?? 0}
            incidentCount={incidentCountByCameraId[camera.id] ?? 0}
            onSelect={() => onSelectCamera(camera)}
            onDrag={() => onDragCamera?.(camera)}
            onToggleFavorite={() => toggleFavorite(camera.id)}
            theme={theme}
          />
        ))}
    </div>
  );
}

// ── Camera item component ────────────────────────────────────────────────────

function CameraItem({
  camera,
  level,
  isFavorite,
  onSelect,
  onDrag,
  onToggleFavorite,
  theme,
  hasActiveIncident,
  alertCount = 0,
  incidentCount = 0,
}: {
  camera: VMSCamera;
  level: number;
  isFavorite: boolean;
  onSelect: () => void;
  onDrag?: () => void;
  onToggleFavorite: () => void;
  theme: any;
  hasActiveIncident?: boolean;
  alertCount?: number;
  incidentCount?: number;
}) {
  const isOnline = camera.status === 'online';

  return (
    <div
      onClick={onSelect}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('camera', JSON.stringify(camera));
        onDrag?.();
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '7px 12px',
        paddingLeft: 12 + level * 16 + 18,
        cursor: 'pointer',
        borderBottom: `1px solid ${theme.colors.border}`,
        background: hasActiveIncident ? 'rgba(255,59,59,0.04)' : 'transparent',
        transition: 'background 0.15s',
        borderLeft: hasActiveIncident ? '2px solid rgba(255,59,59,0.4)' : '2px solid transparent',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(0,229,255,0.05)')}
      onMouseLeave={(e) =>
        (e.currentTarget.style.background = hasActiveIncident
          ? 'rgba(255,59,59,0.04)'
          : 'transparent')
      }
    >
      {/* Status indicator */}
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <Circle
          size={7}
          fill={isOnline ? '#00FF9C' : '#FF3B3B'}
          color={isOnline ? '#00FF9C' : '#FF3B3B'}
        />
        {/* Recording pulse overlay */}
        {camera.recording && (
          <div
            className="vms-rec-blink"
            style={{
              position: 'absolute',
              top: -1,
              right: -1,
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: '#FF3B3B',
              border: '1px solid #0a1520',
            }}
          />
        )}
      </div>

      {/* Camera icon */}
      <Video
        size={12}
        color={hasActiveIncident ? '#FF5252' : theme.colors.textMuted}
        style={{ flexShrink: 0 }}
      />

      {/* Name + Location */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 10,
            fontWeight: hasActiveIncident ? 700 : 500,
            color: hasActiveIncident ? '#FF5252' : theme.colors.textPrimary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {camera.name}
        </div>
        {camera.location && (
          <div
            style={{
              fontSize: 8,
              color: theme.colors.textMuted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {camera.location}
          </div>
        )}
      </div>

      {/* Badges */}
      <div style={{ display: 'flex', gap: 3, alignItems: 'center', flexShrink: 0 }}>
        {incidentCount > 0 && (
          <div
            style={{
              minWidth: 13,
              height: 13,
              borderRadius: 7,
              background: '#FF3B3B',
              color: '#fff',
              fontSize: 7,
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 2px',
            }}
          >
            {incidentCount}
          </div>
        )}
        {alertCount > 0 && (
          <div
            style={{
              minWidth: 13,
              height: 13,
              borderRadius: 7,
              background: '#FFB020',
              color: '#000',
              fontSize: 7,
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 2px',
            }}
          >
            {alertCount}
          </div>
        )}
        {camera.is_ptz && (
          <span
            style={{
              fontSize: 7,
              padding: '1px 3px',
              borderRadius: 3,
              background: 'rgba(0,229,255,0.12)',
              color: '#00E5FF',
              fontWeight: 700,
              letterSpacing: 0.5,
            }}
          >
            PTZ
          </span>
        )}
        {hasActiveIncident && (
          <AlertTriangle size={10} color="#FF3B3B" />
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            padding: 1,
            color: isFavorite ? '#FFD700' : theme.colors.textMuted,
          }}
        >
          <Star size={10} fill={isFavorite ? '#FFD700' : 'none'} />
        </button>
      </div>
    </div>
  );
}
