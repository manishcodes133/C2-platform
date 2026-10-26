/** Minimal WHEP (WebRTC-HTTP egress) client for MediaMTX. */

export interface WhepSession {
  pc: RTCPeerConnection;
  /** WHEP resource URL to DELETE on teardown, when the server returned one. */
  resource: string | null;
}

const waitForIceGathering = (pc: RTCPeerConnection, timeoutMs: number): Promise<void> =>
  new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") {
      resolve();
      return;
    }
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      window.clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = window.setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", onChange);
  });

/**
 * Negotiate a receive-only video session. Resolves once the answer is applied;
 * `onTrack` fires when media arrives. On any failure the peer connection is
 * closed before the error propagates, so a failed attempt never leaks one.
 */
export const openWhep = async (
  whepUrl: string,
  signal: AbortSignal,
  onTrack: (stream: MediaStream) => void,
): Promise<WhepSession> => {
  // No STUN: MediaMTX advertises its own host candidates (webrtcICEServers2 is empty).
  const pc = new RTCPeerConnection({ iceServers: [] });
  try {
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream) onTrack(stream);
    };

    await pc.setLocalDescription(await pc.createOffer());
    await waitForIceGathering(pc, 1500);

    const response = await fetch(whepUrl, {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: pc.localDescription?.sdp ?? "",
      signal,
    });
    if (response.status !== 201) {
      throw new Error(`WHEP negotiation failed (${response.status})`);
    }

    const location = response.headers.get("Location");
    const resource = location ? new URL(location, whepUrl).toString() : null;
    await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
    return { pc, resource };
  } catch (err) {
    pc.close();
    throw err;
  }
};

/** Close the peer connection and release the server-side WHEP session (best effort). */
export const closeWhep = (session: WhepSession): void => {
  session.pc.ontrack = null;
  session.pc.onconnectionstatechange = null;
  session.pc.close();
  if (session.resource) {
    void fetch(session.resource, { method: "DELETE", keepalive: true }).catch(() => undefined);
  }
};
