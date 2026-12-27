import { useEffect, useRef, useState } from "react";
import api from "../api.js";
import { startRingtone } from "../ringtone.js";

const FALLBACK_ICE = [{ urls: "stun:stun.l.google.com:19302" }];

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const MEDIA_ERRORS = {
  NotAllowedError: "Allow microphone and camera access in your browser to make calls.",
  NotFoundError: "No microphone or camera was found on this device.",
  NotReadableError: "Your microphone or camera is being used by another app.",
};

/**
 * One-to-one voice/video calls with WebRTC.
 * The socket only carries the setup messages (offer, answer, ICE candidates);
 * audio and video travel directly between the two browsers (or via a TURN relay).
 */
export default function useCall({ getSocket }) {
  // call = { id, conversationId, peer: {_id, name}, kind, direction: "out" | "in",
  //          status: "calling" | "ringing" | "connecting" | "active", muted, cameraOff, unstable, connectedAt }
  const [call, setCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [notice, setNotice] = useState("");

  const callRef = useRef(null); // source of truth (event handlers read this, never stale)
  const pcRef = useRef(null);
  const localRef = useRef(null);
  const pendingIce = useRef([]);
  const iceCache = useRef(null);
  const noticeTimer = useRef(null);

  const isCurrent = (id) => callRef.current?.id === id;

  const begin = (c) => {
    callRef.current = c;
    setCall(c);
  };
  const update = (patch) => {
    if (!callRef.current) return;
    callRef.current = { ...callRef.current, ...patch };
    setCall(callRef.current);
  };

  const flash = (message) => {
    setNotice(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 4500);
  };

  const cleanup = () => {
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    pendingIce.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    callRef.current = null;
    setCall(null);
  };

  const finish = (message) => {
    cleanup();
    if (message) flash(message);
  };

  const getIceServers = async () => {
    const cached = iceCache.current;
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.servers;
    try {
      const { data } = await api.get("/calls/ice");
      iceCache.current = { servers: data.iceServers, at: Date.now() };
      return data.iceServers;
    } catch {
      return FALLBACK_ICE;
    }
  };

  // warm up the relay credentials so calls connect faster
  useEffect(() => {
    getIceServers();
  }, []);

  const getMedia = async (kind) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Calls need a secure (https) connection and an up-to-date browser.");
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: kind === "video" ? { facingMode: "user" } : false,
      });
    } catch (err) {
      throw new Error(MEDIA_ERRORS[err.name] || "Could not access your microphone or camera.");
    }
  };

  const attachLocal = (stream) => {
    localRef.current = stream;
    setLocalStream(stream);
  };

  const createPeer = async (callId) => {
    const iceServers = await getIceServers();
    if (!isCurrent(callId)) return null;

    const pc = new RTCPeerConnection({ iceServers });

    pc.onicecandidate = (e) => {
      if (e.candidate && isCurrent(callId)) {
        getSocket()?.emit("call:signal", { callId, data: { candidate: e.candidate.toJSON() } });
      }
    };
    pc.ontrack = (e) => {
      if (e.streams[0]) setRemoteStream(e.streams[0]);
    };
    pc.onconnectionstatechange = () => {
      if (!isCurrent(callId)) return;
      const state = pc.connectionState;
      if (state === "connected") {
        update({ status: "active", unstable: false, connectedAt: callRef.current.connectedAt || Date.now() });
      } else if (state === "disconnected") {
        update({ unstable: true });
      } else if (state === "failed") {
        hangup("The connection failed. Check your network and try again.");
      }
    };

    localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current));
    pcRef.current = pc;
    return pc;
  };

  // ---------- actions ----------
  const startCall = async (conversationId, peer, kind) => {
    if (callRef.current) return;
    const socket = getSocket();
    if (!socket?.connected) return flash("You're offline. Reconnecting…");

    const id = newId();
    begin({ id, conversationId, peer, kind, direction: "out", status: "calling", muted: false, cameraOff: false });

    let stream;
    try {
      stream = await getMedia(kind);
    } catch (err) {
      if (isCurrent(id)) finish(err.message);
      return;
    }
    if (!isCurrent(id)) {
      stream.getTracks().forEach((t) => t.stop()); // cancelled while the permission prompt was open
      return;
    }
    attachLocal(stream);

    socket.timeout(10000).emit("call:invite", { callId: id, conversationId, kind }, (err, res) => {
      if (!isCurrent(id)) return;
      if (err) return finish("The server did not respond. Try again.");
      if (res?.error) finish(res.error);
    });
  };

  const accept = async () => {
    const c = callRef.current;
    if (!c || c.direction !== "in" || c.status !== "ringing") return;
    update({ status: "connecting", muted: false, cameraOff: false });
    try {
      const stream = await getMedia(c.kind);
      if (!isCurrent(c.id)) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      attachLocal(stream);
      const pc = await createPeer(c.id);
      if (!pc) return;
      getSocket()?.emit("call:accept", { callId: c.id });
    } catch (err) {
      if (isCurrent(c.id)) {
        getSocket()?.emit("call:reject", { callId: c.id });
        finish(err.message);
      }
    }
  };

  const decline = () => {
    const c = callRef.current;
    if (!c) return;
    getSocket()?.emit("call:reject", { callId: c.id });
    finish();
  };

  const hangup = (message) => {
    const c = callRef.current;
    if (!c) return;
    getSocket()?.emit("call:end", { callId: c.id });
    finish(typeof message === "string" ? message : "");
  };

  const toggleMute = () => {
    const c = callRef.current;
    if (!c || !localRef.current) return;
    const muted = !c.muted;
    localRef.current.getAudioTracks().forEach((t) => (t.enabled = !muted));
    update({ muted });
  };

  const toggleCamera = () => {
    const c = callRef.current;
    if (!c || !localRef.current) return;
    const cameraOff = !c.cameraOff;
    localRef.current.getVideoTracks().forEach((t) => (t.enabled = !cameraOff));
    update({ cameraOff });
  };

  // ---------- socket events ----------
  const handlers = {
    onCallIncoming: ({ callId, conversationId, kind, from }) => {
      if (callRef.current) {
        getSocket()?.emit("call:reject", { callId, reason: "busy" });
        return;
      }
      begin({ id: callId, conversationId, peer: from, kind, direction: "in", status: "ringing", muted: false, cameraOff: false });
    },

    // the other person answered: now we (the caller) create the offer
    onCallAccepted: async ({ callId }) => {
      const c = callRef.current;
      if (!c || c.id !== callId || c.direction !== "out") return;
      update({ status: "connecting" });
      try {
        const pc = await createPeer(callId);
        if (!pc) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        getSocket()?.emit("call:signal", { callId, data: { description: { type: offer.type, sdp: offer.sdp } } });
      } catch (err) {
        console.error(err);
        hangup("Could not start the call.");
      }
    },

    onCallSignal: async ({ callId, data }) => {
      const pc = pcRef.current;
      if (!isCurrent(callId) || !pc) return;
      try {
        if (data.description) {
          await pc.setRemoteDescription(data.description);
          if (data.description.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            getSocket()?.emit("call:signal", {
              callId,
              data: { description: { type: answer.type, sdp: answer.sdp } },
            });
          }
          // candidates that arrived early can be added now
          for (const cand of pendingIce.current) await pc.addIceCandidate(cand).catch(() => {});
          pendingIce.current = [];
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
          else pendingIce.current.push(data.candidate);
        }
      } catch (err) {
        console.error("Signal error:", err);
      }
    },

    onCallRejected: ({ callId, reason }) => {
      const c = callRef.current;
      if (!c || c.id !== callId) return;
      finish(reason === "busy" ? `${c.peer.name} is busy.` : `${c.peer.name} declined the call.`);
    },

    onCallEnded: ({ callId, reason }) => {
      const c = callRef.current;
      if (!c || c.id !== callId) return;
      let message = "Call ended.";
      if (reason === "timeout") message = c.direction === "out" ? `${c.peer.name} didn't answer.` : `Missed call from ${c.peer.name}.`;
      else if (reason === "disconnected") message = `${c.peer.name} lost connection.`;
      else if (c.direction === "in" && c.status === "ringing") message = `Missed call from ${c.peer.name}.`;
      else if (c.status !== "active") message = "Call cancelled.";
      finish(message);
    },

    // another tab/device of mine already answered or declined
    onCallHandled: ({ callId }) => {
      const c = callRef.current;
      if (c && c.id === callId && c.direction === "in" && c.status === "ringing") {
        finish("Answered on another device.");
      }
    },
  };

  // if my own connection to the server drops, the server hangs up for the other person too
  const onSocketLost = () => {
    if (callRef.current) finish("Connection lost. The call ended.");
  };

  // ringtone: incoming ring for the callee, soft ringback for the caller
  useEffect(() => {
    if (!call) return;
    if (call.direction === "in" && call.status === "ringing") return startRingtone("incoming");
    if (call.direction === "out" && call.status === "calling") return startRingtone("outgoing");
  }, [call?.id, call?.direction, call?.status]);

  // leaving the page / logging out hangs up
  useEffect(
    () => () => {
      if (callRef.current) getSocket()?.emit("call:end", { callId: callRef.current.id });
      pcRef.current?.close();
      localRef.current?.getTracks().forEach((t) => t.stop());
      clearTimeout(noticeTimer.current);
    },
    []
  );

  return {
    call, localStream, remoteStream, notice,
    startCall, accept, decline, hangup, toggleMute, toggleCamera,
    handlers, onSocketLost,
  };
}