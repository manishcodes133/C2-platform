/**
 * C2-native (ONVIF / manual RTSP) camera providers.
 *
 * Native cameras are stored like any other VMS camera but have no external
 * VMS, so provider-specific actions (recorded playback, bookmarks, server-side
 * snapshots, PTZ) are not available for them.
 */

export const NATIVE_PROVIDERS = ["native_onvif", "native_rtsp"] as const;

export const NATIVE_SOURCE_LABEL = "C2 Native";

export const isNativeProvider = (provider?: string | null): boolean =>
  !!provider && (NATIVE_PROVIDERS as readonly string[]).includes(provider.toLowerCase());

export const nativeConnectionLabel = (provider?: string | null): string =>
  provider?.toLowerCase() === "native_onvif" ? "ONVIF" : "RTSP";
