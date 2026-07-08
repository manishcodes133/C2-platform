/**
 * CameraTree Component
 * ====================
 * Hierarchical camera tree with Management Server → Recording Server → Camera structure.
 * Supports search, filtering, favorites, and drag-to-grid.
 * 
 * Usage:
 *   <CameraTree
 *     cameras={cameras}
 *     groups={groups}
 *     hierarchy={hierarchy}
 *     onSelectCamera={handleSelect}
 *   />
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
  Filter,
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
}

type FilterType = 'all' | 'online' | 'offline' | 'ptz' | 'favorites' | 'recording';

export default function CameraTree({
  cameras = [],
  groups = [],
  hierarchy,
  onSelectCamera,
  onDragCamera,
}: CameraTreeProps) {
  const { theme } = useTheme();
  
  // Ensure arrays are never undefined
  const safeCameras = cameras ?? [];
  const safeGroups = groups ?? [];
  
  // Store
  const search = useVmsStore((s) => s.cameraSearch) ?? '';
  const setSearch = useVmsStore((s) => s.setCameraSearch);
  const favoriteIds = useVmsStore((s) => s.favoriteIds) ?? [];
  const toggleFavorite = useVmsStore((s) => s.toggleFavorite);
  
  // Local state
  const [filter, setFilter] = useState<FilterType>('all');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['root']));
  
  // Toggle node expansion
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
  
  // Filter cameras
  const filteredCameras = useMemo(() => {
    if (!safeCameras || safeCameras.length === 0) return [];
    
    const q = (search || '').toLowerCase().trim();
    
    return safeCameras.filter((c) => {
      if (!c) return false;
      
      // Text search
      if (q) {
        const matchesSearch =
          (c.name || '').toLowerCase().includes(q) ||
          (c.location || '').toLowerCase().includes(q) ||
          (c.id || '').toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }
      
      // Filter type
      switch (filter) {
        case 'online':
          return c.status === 'online';
        case 'offline':
          return c.status === 'offline';
        case 'ptz':
          return c.ptz_capable;
        case 'favorites':
          return favoriteIds.includes(c.id);
        case 'recording':
          return c.recording;
        default:
          return true;
      }
    });
  }, [safeCameras, search, filter, favoriteIds]);
  
  console.log("safeCameras", safeCameras.length);
  console.log("hierarchy", hierarchy);
  // Build tree structure
  const treeData = useMemo((): ServerNode[] => {
    // If we have hierarchy data, use it
    // if (hierarchy && typeof hierarchy === 'object' && Object.keys(hierarchy).length > 0) {
    //   return Object.entries(hierarchy).map(([serverId, server]) => ({
    //     id: serverId,
    //     name: server?.name || 'Unknown Server',
    //     type: 'management' as const,
    //     cameras: (server?.cameras ?? []).filter((c) =>
    //       filteredCameras.some((fc) => fc.id === c?.id)
    //     ),
    //   }));
    // }
    
    // Otherwise, group by group_id
    const groupMap = new Map<string, VMSCamera[]>();
    
    filteredCameras.forEach((camera) => {
      if (!camera) return;
      const groupId = camera.group_id || 'ungrouped';
      if (!groupMap.has(groupId)) {
        groupMap.set(groupId, []);
      }
      groupMap.get(groupId)!.push(camera);
    });
    
    return Array.from(groupMap.entries()).map(([groupId, groupCameras]) => {
      const group = safeGroups.find((g) => g?.id === groupId);
      return {
        id: groupId,
        name: group?.name || 'Ungrouped',
        type: 'group' as const,
        cameras: groupCameras ?? [],
      };
    });
  }, [hierarchy, safeGroups, filteredCameras]);
  
  // Camera counts
  const counts = useMemo(() => {
    if (!safeCameras || safeCameras.length === 0) {
      return { all: 0, online: 0, offline: 0, ptz: 0, favorites: 0, recording: 0 };
    }
    
    const online = safeCameras.filter((c) => c?.status === 'online').length;
    const ptz = safeCameras.filter((c) => c?.ptz_capable).length;
    const favs = safeCameras.filter((c) => c && favoriteIds.includes(c.id)).length;
    const recording = safeCameras.filter((c) => c?.recording).length;
    
    return {
      all: safeCameras.length,
      online,
      offline: safeCameras.length - online,
      ptz,
      favorites: favs,
      recording,
    };
  }, [safeCameras, favoriteIds]);
  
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
              fontSize: 11,
              fontWeight: 700,
              color: theme.colors.textMuted,
              letterSpacing: 1,
            }}
          >
            CAMERAS ({counts.all})
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <span style={{ fontSize: 10, color: '#00FF9C' }}>● {counts.online}</span>
            <span style={{ fontSize: 10, color: '#FF3B3B' }}>● {counts.offline}</span>
          </div>
        </div>
        
        {/* Search */}
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search
            size={14}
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
              padding: '7px 10px 7px 28px',
              borderRadius: 6,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 12,
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>
        
        {/* Filter pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {[
            { key: 'all', label: 'All' },
            { key: 'online', label: 'Online' },
            { key: 'ptz', label: 'PTZ' },
            { key: 'favorites', label: '★' },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setFilter(key as FilterType)}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                background: filter === key ? 'rgba(0,229,255,0.15)' : 'transparent',
                border: `1px solid ${filter === key ? '#00E5FF' : theme.colors.border}`,
                color: filter === key ? '#00E5FF' : theme.colors.textMuted,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      
      {/* Tree */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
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
            theme={theme}
          />
        ))}
        
        {treeData.length === 0 && (
          <div
            style={{
              padding: 20,
              textAlign: 'center',
              color: theme.colors.textMuted,
              fontSize: 12,
            }}
          >
            No cameras found
          </div>
        )}
      </div>
    </div>
  );
}

// Tree node component
function TreeNode({
  node,
  level,
  expanded,
  onToggle,
  onSelectCamera,
  onDragCamera,
  favoriteIds,
  toggleFavorite,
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
  theme: any;
}) {
  const hasChildren = (node.cameras?.length ?? 0) > 0 || (node.children?.length ?? 0) > 0;
  const onlineCount = node.cameras?.filter((c) => c.status === 'online').length ?? 0;
  const totalCount = node.cameras?.length ?? 0;
  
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
          padding: '8px 12px',
          paddingLeft: 12 + level * 16,
          cursor: 'pointer',
          borderBottom: `1px solid ${theme.colors.border}`,
          background: expanded ? 'rgba(0,229,255,0.03)' : 'transparent',
        }}
      >
        {hasChildren ? (
          expanded ? (
            <ChevronDown size={14} color={theme.colors.textMuted} />
          ) : (
            <ChevronRight size={14} color={theme.colors.textMuted} />
          )
        ) : (
          <div style={{ width: 14 }} />
        )}
        
        <NodeIcon size={14} color="#00E5FF" />
        
        <span
          style={{
            flex: 1,
            fontSize: 12,
            fontWeight: 600,
            color: theme.colors.textPrimary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {node.name}
        </span>
        
        <span style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {onlineCount}/{totalCount}
        </span>
      </div>
      
      {/* Cameras */}
      {expanded && node.cameras?.map((camera) => (
        <CameraItem
          key={camera.id}
          camera={camera}
          level={level + 1}
          isFavorite={favoriteIds.includes(camera.id)}
          onSelect={() => onSelectCamera(camera)}
          onDrag={() => onDragCamera?.(camera)}
          onToggleFavorite={() => toggleFavorite(camera.id)}
          theme={theme}
        />
      ))}
    </div>
  );
}

// Camera item component
function CameraItem({
  camera,
  level,
  isFavorite,
  onSelect,
  onDrag,
  onToggleFavorite,
  theme,
}: {
  camera: VMSCamera;
  level: number;
  isFavorite: boolean;
  onSelect: () => void;
  onDrag?: () => void;
  onToggleFavorite: () => void;
  theme: any;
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
        gap: 8,
        padding: '8px 12px',
        paddingLeft: 12 + level * 16 + 20,
        cursor: 'pointer',
        borderBottom: `1px solid ${theme.colors.border}`,
        background: 'transparent',
        transition: 'background 0.15s',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(0,229,255,0.05)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      {/* Status indicator */}
      <Circle
        size={8}
        fill={isOnline ? '#00FF9C' : '#FF3B3B'}
        color={isOnline ? '#00FF9C' : '#FF3B3B'}
      />
      
      {/* Camera icon */}
      <Video size={14} color={theme.colors.textMuted} />
      
      {/* Name */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: theme.colors.textPrimary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {camera.name}
        </div>
        <div
          style={{
            fontSize: 9,
            color: theme.colors.textMuted,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {camera.location}
        </div>
      </div>
      
      {/* Badges */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        {camera.ptz_capable && (
          <span
            style={{
              fontSize: 8,
              padding: '1px 4px',
              borderRadius: 3,
              background: 'rgba(0,229,255,0.15)',
              color: '#00E5FF',
              fontWeight: 700,
            }}
          >
            PTZ
          </span>
        )}
        
        {camera.recording && (
          <Circle size={6} fill="#FF3B3B" color="#FF3B3B" />
        )}
        
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            padding: 2,
            color: isFavorite ? '#FFD700' : theme.colors.textMuted,
          }}
        >
          <Star size={12} fill={isFavorite ? '#FFD700' : 'none'} />
        </button>
      </div>
    </div>
  );
}
