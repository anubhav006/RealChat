import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar.jsx";
import { MicIcon, MicOffIcon, PhoneOffIcon, VideoIcon, VideoOffIcon } from "./Icons.jsx";

const clock = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
};

export default function CallScreen({ call, localStream, remoteStream, onHangup, onToggleMute, onToggleCamera }) {
  const remoteRef = useRef(null);
  const localRef = useRef(null);
  const [now, setNow] = useState(Date.now());
  const isVideo = call.kind === "video";

  useEffect(() => {
    if (remoteRef.current) remoteRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = localStream;
  }, [localStream]);

  useEffect(() => {
    if (call.status !== "active") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [call.status]);

  let status = "Connecting…";
  if (call.status === "calling") status = "Calling…";
  if (call.status === "active") status = clock(now - (call.connectedAt || now));
  if (call.unstable) status += " · Reconnecting…";

  return (
    <div className={`call ${isVideo ? "video" : "audio"}`} role="dialog" aria-modal="true" aria-label="Call">
      {isVideo ? (
        <video ref={remoteRef} className="remote-video" autoPlay playsInline />
      ) : (
        <audio ref={remoteRef} autoPlay />
      )}

      {(!isVideo || call.status !== "active") && (
        <div className="call-center">
          <Avatar name={call.peer.name} size={isVideo ? 88 : 128} />
          <h2>{call.peer.name}</h2>
          <p aria-live="polite">{status}</p>
        </div>
      )}

      {isVideo && call.status === "active" && (
        <div className="call-top">
          <strong>{call.peer.name}</strong>
          <span aria-live="polite">{status}</span>
        </div>
      )}

      {isVideo && (
        <div className={`local-tile ${call.cameraOff ? "off" : ""}`}>
          <video ref={localRef} autoPlay playsInline muted />
          {call.cameraOff && <span>Camera off</span>}
        </div>
      )}

      <div className="call-controls">
        <button
          type="button"
          className={`round ${call.muted ? "toggled" : ""}`}
          onClick={onToggleMute}
          aria-label={call.muted ? "Unmute microphone" : "Mute microphone"}
          aria-pressed={call.muted}
          title={call.muted ? "Unmute" : "Mute"}
        >
          {call.muted ? <MicOffIcon width={24} height={24} /> : <MicIcon width={24} height={24} />}
        </button>
        {isVideo && (
          <button
            type="button"
            className={`round ${call.cameraOff ? "toggled" : ""}`}
            onClick={onToggleCamera}
            aria-label={call.cameraOff ? "Turn camera on" : "Turn camera off"}
            aria-pressed={call.cameraOff}
            title={call.cameraOff ? "Camera on" : "Camera off"}
          >
            {call.cameraOff ? <VideoOffIcon width={24} height={24} /> : <VideoIcon width={24} height={24} />}
          </button>
        )}
        <button type="button" className="round danger" onClick={() => onHangup()} aria-label="End call" title="End call">
          <PhoneOffIcon width={26} height={26} />
        </button>
      </div>
    </div>
  );
}