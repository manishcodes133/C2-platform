// /**
//  * useWebRTC Hook
//  * ==============
//  * React hook for WebRTC video streaming via MediaMTX WHEP protocol.
//  * 
//  * Usage:
//  *   const { stream, status, connect, disconnect } = useWebRTC(cameraId);
//  *   
//  *   useEffect(() => {
//  *     connect();
//  *     return () => disconnect();
//  *   }, []);
//  *   
//  *   <video ref={videoRef} srcObject={stream} autoPlay />
//  */

// import { useState, useCallback, useRef, useEffect } from 'react';

// export type WebRTCStatus = 'idle' | 'connecting' | 'connected' | 'error' | 'closed';

// interface WebRTCOptions {
//   autoConnect?: boolean;
//   reconnectDelay?: number;
//   maxReconnectAttempts?: number;
// }

// interface UseWebRTCResult {
//   stream: MediaStream | null;
//   status: WebRTCStatus;
//   error: string | null;
//   connect: () => Promise<void>;
//   disconnect: () => void;
//   reconnect: () => Promise<void>;
// }

// /**
//  * Get stream URLs from backend
//  */
// async function getStreamInfo(cameraId: string): Promise<{
//   whep_url: string;
//   ice_servers?: RTCIceServer[];
// }> {
//   // const response = await fetch(`/api/vms/cameras/${cameraId}/stream/webrtc`, {
//   //   method: 'POST',
//   //   headers: { 'Content-Type': 'application/json' },
//   // });
//   const response = await fetch(
//   `http://localhost:8000/api/vms/cameras/${cameraId}/stream/webrtc`,
//   {
//     method: "POST",
//     headers: {
//       "Content-Type": "application/json",
//     },
//   }
// );
  
//   if (!response.ok) {
//     throw new Error(`Failed to get stream info: ${response.status},${cameraId}`);
//   }
  
//   return response.json();
// }

// /**
//  * WHEP (WebRTC-HTTP Egress Protocol) client
//  * Connects to MediaMTX WebRTC endpoint
//  */
// async function connectWHEP(
//   whepUrl: string,
//   iceServers: RTCIceServer[],
// ): Promise<{ pc: RTCPeerConnection; stream: MediaStream }> {
//   // Create peer connection
//   const pc = new RTCPeerConnection({
//     iceServers: iceServers.length > 0 ? iceServers : [
//       { urls: 'stun:stun.l.google.com:19302' },
//     ],
//   });
  
//   // Add transceivers for receiving video and audio
//   pc.addTransceiver('video', { direction: 'recvonly' });
//   pc.addTransceiver('audio', { direction: 'recvonly' });
  
//   // Create offer
//   const offer = await pc.createOffer();
//   await pc.setLocalDescription(offer);
  
//   // Wait for ICE gathering to complete (or timeout after 2s)
//   await new Promise<void>((resolve) => {
//     if (pc.iceGatheringState === 'complete') {
//       resolve();
//       return;
//     }
    
//     const timeout = setTimeout(resolve, 2000);
    
//     pc.onicegatheringstatechange = () => {
//       if (pc.iceGatheringState === 'complete') {
//         clearTimeout(timeout);
//         resolve();
//       }
//     };
//   });
  
//   // Send offer to WHEP endpoint
//   const response = await fetch(whepUrl, {
//     method: 'POST',
//     headers: {
//       'Content-Type': 'application/sdp',
//     },
//     body: pc.localDescription?.sdp,
//   });
  
//   if (response.status !== 201) {
//     pc.close();
//     throw new Error(`WHEP negotiation failed: ${response.status}`);
//   }
  
//   // Set remote description from answer
//   const answerSdp = await response.text();
//   await pc.setRemoteDescription({
//     type: 'answer',
//     sdp: answerSdp,
//   });
  
//   // Wait for stream
//   const stream = await new Promise<MediaStream>((resolve, reject) => {
//     const timeout = setTimeout(() => {
//       reject(new Error('Stream timeout'));
//     }, 10000);
    
//     pc.ontrack = (event) => {
//       if (event.streams[0]) {
//         clearTimeout(timeout);
//         resolve(event.streams[0]);
//       }
//     };
//   });
  
//   return { pc, stream };
// }

// /**
//  * WebRTC streaming hook
//  */
// export function useWebRTC(
//   cameraId: string,
//   options: WebRTCOptions = {},
// ): UseWebRTCResult {
//   const {
//     autoConnect = false,
//     reconnectDelay = 3000,
//     maxReconnectAttempts = 5,
//   } = options;
  
//   const [stream, setStream] = useState<MediaStream | null>(null);
//   const [status, setStatus] = useState<WebRTCStatus>('idle');
//   const [error, setError] = useState<string | null>(null);
  
//   const pcRef = useRef<RTCPeerConnection | null>(null);
//   const reconnectAttemptsRef = useRef(0);
//   const reconnectTimeoutRef = useRef<number | null>(null);
  
//   // Cleanup function
//   const cleanup = useCallback(() => {
//     if (reconnectTimeoutRef.current) {
//       clearTimeout(reconnectTimeoutRef.current);
//       reconnectTimeoutRef.current = null;
//     }
    
//     if (pcRef.current) {
//       pcRef.current.close();
//       pcRef.current = null;
//     }
    
//     if (stream) {
//       stream.getTracks().forEach(track => track.stop());
//     }
    
//     setStream(null);
//   }, [stream]);
  
//   // Connect to stream
//   const connect = useCallback(async () => {
//     if (status === 'connecting' || status === 'connected') {
//       return;
//     }
    
//     cleanup();
//     setStatus('connecting');
//     setError(null);
    
//     try {
//       // Get WHEP URL from backend
//       const { whep_url, ice_servers = [] } = await getStreamInfo(cameraId);
      
//       // Connect via WHEP
//       const { pc, stream: mediaStream } = await connectWHEP(whep_url, ice_servers);
      
//       pcRef.current = pc;
//       setStream(mediaStream);
//       setStatus('connected');
//       reconnectAttemptsRef.current = 0;
      
//       // Handle connection state changes
//       pc.onconnectionstatechange = () => {
//         if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
//           setStatus('error');
//           setError('Connection lost');
          
//           // Auto-reconnect if enabled
//           if (reconnectAttemptsRef.current < maxReconnectAttempts) {
//             reconnectTimeoutRef.current = window.setTimeout(() => {
//               reconnectAttemptsRef.current++;
//               connect();
//             }, reconnectDelay);
//           }
//         }
//       };
      
//     } catch (err) {
//       const message = err instanceof Error ? err.message : 'Connection failed';
//       setError(message);
//       setStatus('error');
      
//       // Auto-reconnect on error
//       if (reconnectAttemptsRef.current < maxReconnectAttempts) {
//         reconnectTimeoutRef.current = window.setTimeout(() => {
//           reconnectAttemptsRef.current++;
//           connect();
//         }, reconnectDelay);
//       }
//     }
//   }, [cameraId, status, cleanup, reconnectDelay, maxReconnectAttempts]);
  
//   // Disconnect
//   const disconnect = useCallback(() => {
//     cleanup();
//     setStatus('closed');
//     reconnectAttemptsRef.current = maxReconnectAttempts; // Prevent auto-reconnect
//   }, [cleanup, maxReconnectAttempts]);
  
//   // Reconnect
//   const reconnect = useCallback(async () => {
//     reconnectAttemptsRef.current = 0;
//     await connect();
//   }, [connect]);
  
//   // Auto-connect on mount if enabled
//   useEffect(() => {
//     if (autoConnect) {
//       connect();
//     }
    
//     return () => {
//       cleanup();
//     };
//   }, [autoConnect]); // eslint-disable-line react-hooks/exhaustive-deps
  
//   // Cleanup on camera change
//   useEffect(() => {
//     return () => {
//       cleanup();
//     };
//   }, [cameraId]); // eslint-disable-line react-hooks/exhaustive-deps
  
//   return {
//     stream,
//     status,
//     error,
//     connect,
//     disconnect,
//     reconnect,
//   };
// }

// export default useWebRTC;




/**
 * useWebRTC.ts
 * Production-ready WebRTC hook for MediaMTX (WHEP)
 *
 * Improvements:
 * - Fixes ontrack race condition
 * - Better cleanup using refs
 * - AbortController support
 * - Safer reconnect logic
 * - ICE / connection state logging
 * - Uses VITE_API_URL if provided
 */

import { useState, useCallback, useRef, useEffect } from "react";

export type WebRTCStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "error"
  | "closed";

interface WebRTCOptions {
  autoConnect?: boolean;
  reconnectDelay?: number;
  maxReconnectAttempts?: number;
}

interface UseWebRTCResult {
  stream: MediaStream | null;
  status: WebRTCStatus;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  reconnect: () => Promise<void>;
}

const API =
  import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function getStreamInfo(cameraId: string): Promise<{
  whep_url: string;
  ice_servers?: RTCIceServer[];
}> {
  const response = await fetch(
    `${API}/api/vms/cameras/${cameraId}/stream/webrtc`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      `Failed to get stream info (${response.status})`
    );
  }

  return response.json();
}

async function connectWHEP(
  whepUrl: string,
  iceServers: RTCIceServer[],
  signal: AbortSignal
): Promise<{
  pc: RTCPeerConnection;
  stream: MediaStream;
}> {
  const pc = new RTCPeerConnection({
    iceServers:
      iceServers.length > 0
        ? iceServers
        : [{ urls: "stun:stun.l.google.com:19302" }],
  });

  pc.addTransceiver("video", {
    direction: "recvonly",
  });

  console.log("Creating SDP offer...");

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  await new Promise<void>((resolve) => {
    if (pc.iceGatheringState === "complete") {
      resolve();
      return;
    }

    const handler = () => {
      if (pc.iceGatheringState === "complete") {
        pc.removeEventListener(
          "icegatheringstatechange",
          handler
        );
        resolve();
      }
    };

    pc.addEventListener(
      "icegatheringstatechange",
      handler
    );

    setTimeout(resolve, 2000);
  });

  console.log("Sending offer...");

  const response = await fetch(whepUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/sdp",
    },
    body: pc.localDescription?.sdp,
    signal,
  });

  if (response.status !== 201) {
    pc.close();
    throw new Error(
      `WHEP negotiation failed (${response.status})`
    );
  }

  const answer = await response.text();

  const streamPromise = new Promise<MediaStream>(
    (resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Stream timeout"));
      }, 10000);

      pc.ontrack = (event) => {
        clearTimeout(timeout);
        console.log("Track received");
        resolve(event.streams[0]);
      };
    }
  );

  await pc.setRemoteDescription({
    type: "answer",
    sdp: answer,
  });

  const stream = await streamPromise;

  return { pc, stream };
}

export function useWebRTC(
  cameraId: string,
  options: WebRTCOptions = {}
): UseWebRTCResult {
  const {
    autoConnect = false,
    reconnectDelay = 3000,
    maxReconnectAttempts = 5,
  } = options;

  const [stream, setStream] =
    useState<MediaStream | null>(null);
  const [status, setStatus] =
    useState<WebRTCStatus>("idle");
  const [error, setError] =
    useState<string | null>(null);

  const streamRef =
    useRef<MediaStream | null>(null);
  const pcRef =
    useRef<RTCPeerConnection | null>(null);
  const abortRef =
    useRef<AbortController | null>(null);
  const reconnectRef = useRef(0);
  const timerRef = useRef<number>();
  const manualDisconnect = useRef(false);

  const cleanup = useCallback(() => {
    abortRef.current?.abort();

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    pcRef.current?.close();
    pcRef.current = null;

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    setStream(null);
  }, []);

  const connect = useCallback(async () => {
    if (
      status === "connecting" ||
      status === "connected"
    ) {
      return;
    }

    manualDisconnect.current = false;

    cleanup();

    setStatus("connecting");
    setError(null);

    try {
      const controller = new AbortController();
      abortRef.current = controller;

      const { whep_url, ice_servers = [] } =
        await getStreamInfo(cameraId);

      const { pc, stream } =
        await connectWHEP(
          whep_url,
          ice_servers,
          controller.signal
        );

      pcRef.current = pc;
      streamRef.current = stream;

      setStream(stream);
      setStatus("connected");

      reconnectRef.current = 0;

      pc.oniceconnectionstatechange = () => {
        console.log(
          "ICE:",
          pc.iceConnectionState
        );
      };

      pc.onconnectionstatechange = () => {
        console.log(
          "Connection:",
          pc.connectionState
        );

        switch (pc.connectionState) {
          case "connected":
            setStatus("connected");
            break;

          case "failed":
          case "disconnected":
            setStatus("error");
            setError("Connection lost");

            if (
              !manualDisconnect.current &&
              reconnectRef.current <
                maxReconnectAttempts
            ) {
              timerRef.current = window.setTimeout(
                () => {
                  reconnectRef.current++;
                  connect();
                },
                reconnectDelay
              );
            }
            break;

          case "closed":
            setStatus("closed");
            break;
        }
      };
    } catch (e) {
      if (
        e instanceof DOMException &&
        e.name === "AbortError"
      ) {
        return;
      }

      const msg =
        e instanceof Error
          ? e.message
          : "Connection failed";

      setError(msg);
      setStatus("error");
    }
  }, [
    cameraId,
    cleanup,
    reconnectDelay,
    maxReconnectAttempts,
    status,
  ]);

  const disconnect = useCallback(() => {
    manualDisconnect.current = true;
    cleanup();
    setStatus("closed");
  }, [cleanup]);

  const reconnect = useCallback(async () => {
    reconnectRef.current = 0;
    await connect();
  }, [connect]);

  useEffect(() => {
    if (autoConnect) {
      connect();
    }

    return cleanup;
  }, [autoConnect]);

  useEffect(() => cleanup, [cameraId]);

  return {
    stream,
    status,
    error,
    connect,
    disconnect,
    reconnect,
  };
}

export default useWebRTC;
