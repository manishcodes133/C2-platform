/**
 * VMS Hooks
 * =========
 * React hooks for VMS functionality.
 */

export { useWebRTC } from './useWebRTC';
export type { WebRTCStatus } from './useWebRTC';

export { useMilestoneWebRTC } from './useMilestoneWebRTC';
export type { MilestoneWebRTCStatus } from './useMilestoneWebRTC';

export { usePTZ } from './usePTZ';
export type { PTZDirection, ZoomDirection, PTZPreset, PTZStatus } from './usePTZ';

export { useVMSWebSocket } from './useVMSWebSocket';
export type { VMSWebSocketEvent } from './useVMSWebSocket';

export { useSnapshot } from './useSnapshot';
export type { SnapshotResult, UseSnapshotReturn } from './useSnapshot';
