import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import axios from "axios";
import type Hls from "hls.js";
// import "hls.js"
import { requestStreamToken } from "../../../api/mapPopup";
import type {
  PopupAlertSource,
  PopupCamera,
  StreamState,
  StreamTokenResponse,
} from "../../../types/mapPopup";
import { closeWhep, openWhep, type WhepSession } from "../services/whep";

/** Tokens live 180 s; refresh well inside that while the pop-up is open. */
export const TOKEN_REFRESH_MS = 120_000;
const MAX_RECONNECTS = 5;
const WHEP_TRACK_TIMEOUT_MS = 8_000;
const DISCONNECT_GRACE_MS = 4_000;
/** Give up on a connect that never produces a picture (real cameras can be reachable yet silent). */
const CONNECT_TIMEOUT_MS = 25_000;

interface Options {
  camera: PopupCamera;
  /** Alert the token is requested for; read at request time so it may change. */
  alertId: string;
  alertSource: PopupAlertSource;
  /** False => no connection, no token requests (paused / collapsed / over the stream cap). */
  active: boolean;
  videoRef: RefObject<HTMLVideoElement>;
  /** The backend says this alert is acknowledged (409) or gone (404). */
  onAlertClosed: (alertId: string) => void;
}

interface Result {
  state: StreamState;
  message: string | null;
  retry: () => void;
}

const UNAVAILABLE = new Set(["offline", "error", "inactive", "disabled"]);

/**
 * One camera's live view for one pop-up: WebRTC (WHEP) first, HLS fallback,
 * token refresh, auto-reconnect. Everything it opens — peer connection, HLS
 * instance, timers, in-flight requests — is released when `active` goes false
 * or the component unmounts.
 */
export const useCameraStream = ({
  camera,
  alertId,
  alertSource,
  active,
  videoRef,
  onAlertClosed,
}: Options): Result => {
  const [state, setState] = useState<StreamState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  // Latest values for use inside long-lived callbacks without restarting the stream.
  const alertIdRef = useRef(alertId);
  const closedRef = useRef(onAlertClosed);
  alertIdRef.current = alertId;
  closedRef.current = onAlertClosed;

  const cameraId = camera.camera_id;
  const unavailable = UNAVAILABLE.has((camera.status ?? "").toLowerCase());

  useEffect(() => {
    if (!active) {
      setState("paused");
      setMessage(null);
      return undefined;
    }
    if (unavailable) {
      setState("offline");
      setMessage(null);
      return undefined;
    }

    const video = videoRef.current;
    let cancelled = false;
    let attempts = 0;
    let useHls = false;
    let token: StreamTokenResponse | null = null;
    let whep: WhepSession | null = null;
    let hls: Hls | null = null;
    let abort = new AbortController();
    let refreshTimer: number | undefined;
    let reconnectTimer: number | undefined;
    let graceTimer: number | undefined;
    let trackTimer: number | undefined;
    let connectTimer: number | undefined;

    const fail = (text: string) => {
      if (cancelled) return;
      setState("error");
      setMessage(text);
    };

    /** null => fatal (already surfaced); throws on transient errors. */
    const fetchToken = async (): Promise<StreamTokenResponse | null> => {
      try {
        const { data } = await requestStreamToken(cameraId, alertIdRef.current, alertSource);
        token = data;
        return data;
      } catch (err) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status === 409 || status === 404) {
          // Acknowledged elsewhere (or gone): close the pop-up, never retry.
          cancelled = true;
          closedRef.current(alertIdRef.current);
          return null;
        }
        if (status === 403) {
          fail("This camera is no longer available for this alert");
          return null;
        }
        throw err;
      }
    };

    const stopConnection = () => {
      window.clearTimeout(trackTimer);
      window.clearTimeout(graceTimer);
      abort.abort();
      abort = new AbortController();
      if (whep) {
        closeWhep(whep);
        whep = null;
      }
      if (hls) {
        hls.destroy();
        hls = null;
      }
      if (video) {
        video.srcObject = null;
        video.removeAttribute("src");
        video.load();
      }
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      stopConnection();
      attempts += 1;
      if (attempts > MAX_RECONNECTS) {
        fail("Stream dropped");
        return;
      }
      setState("reconnecting");
      reconnectTimer = window.setTimeout(() => void connect(), Math.min(1000 * 2 ** attempts, 10_000));
    };

    const startHls = async (t: StreamTokenResponse) => {
      if (!video || cancelled) return;
      if (hls) {
        hls.destroy();
        hls = null;
      }
      try {
        const { default: HlsCtor } = await import("hls.js");
        if (cancelled || !video.isConnected) return;
        if (HlsCtor.isSupported()) {
          const instance = new HlsCtor({
            lowLatencyMode: true,
            // Every playlist/segment request carries the freshest token.
            xhrSetup: (xhr, url) => {
              const current = token?.token ?? t.token;
              const sep = url.includes("?") ? "&" : "?";
              xhr.open("GET", url.includes("token=") ? url : `${url}${sep}token=${encodeURIComponent(current)}`, true);
            },
          });
          hls = instance;
          instance.on(HlsCtor.Events.ERROR, (_evt, data) => {
            if (data.fatal) scheduleReconnect();
          });
          instance.loadSource(t.hls_url);
          instance.attachMedia(video);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = t.hls_url;
        } else {
          fail("This browser cannot play the camera stream");
          return;
        }
        void video.play().catch(() => undefined);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to initialize HLS stream:", err);
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = t.hls_url;
          void video.play().catch(() => undefined);
        } else {
          fail("Failed to load HLS player");
        }
      }
    };

    const startWhep = async (t: StreamTokenResponse): Promise<boolean> => {
      if (!video) return false;
      try {
        const session = await openWhep(t.whep_url, abort.signal, (stream) => {
          window.clearTimeout(trackTimer);
          video.srcObject = stream;
          void video.play().catch(() => undefined);
        });
        if (cancelled) {
          closeWhep(session);
          return true;
        }
        whep = session;
        session.pc.onconnectionstatechange = () => {
          const s = session.pc.connectionState;
          window.clearTimeout(graceTimer);
          if (s === "failed" || s === "closed") scheduleReconnect();
          else if (s === "disconnected") graceTimer = window.setTimeout(scheduleReconnect, DISCONNECT_GRACE_MS);
        };
        // No media shortly after a successful answer => treat WHEP as unusable.
        trackTimer = window.setTimeout(() => {
          if (!cancelled && !video.srcObject) {
            useHls = true;
            scheduleReconnect();
          }
        }, WHEP_TRACK_TIMEOUT_MS);
        return true;
      } catch {
        return false;
      }
    };

    const connect = async () => {
      if (cancelled) return;
      setState(attempts > 0 ? "reconnecting" : "loading");
      setMessage(null);
      try {
        const t = token ?? (await fetchToken());
        if (!t || cancelled) return;
        if (!useHls && (await startWhep(t))) return;
        if (cancelled) return;
        useHls = true;
        await startHls(t);
      } catch {
        scheduleReconnect();
      }
    };

    const onPlaying = () => {
      window.clearTimeout(connectTimer);
      attempts = 0;
      setState("live");
      setMessage(null);
    };
    video?.addEventListener("playing", onPlaying);

    refreshTimer = window.setInterval(() => {
      void fetchToken().catch(() => undefined);
    }, TOKEN_REFRESH_MS);

    connectTimer = window.setTimeout(() => {
      if (cancelled) return;
      stopConnection();
      window.clearTimeout(reconnectTimer);
      fail("No video received from the camera");
    }, CONNECT_TIMEOUT_MS);

    void connect();

    return () => {
      cancelled = true;
      window.clearTimeout(connectTimer);
      window.clearInterval(refreshTimer);
      window.clearTimeout(reconnectTimer);
      video?.removeEventListener("playing", onPlaying);
      stopConnection();
      token = null; // tokens are never kept beyond the session
    };
    // alertId/onAlertClosed are read through refs on purpose: changing the
    // representative alert of a group must not restart a healthy stream.
  }, [active, unavailable, cameraId, alertSource, nonce, videoRef]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { state, message, retry };
};
