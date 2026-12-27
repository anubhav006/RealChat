import Avatar from "./Avatar.jsx";
import { PhoneIcon, PhoneOffIcon, VideoIcon } from "./Icons.jsx";

export default function IncomingCall({ call, onAccept, onDecline }) {
  const isVideo = call.kind === "video";
  return (
    <div className="incoming-backdrop">
      <div className="incoming" role="alertdialog" aria-modal="true" aria-label={`Incoming call from ${call.peer.name}`}>
        <Avatar name={call.peer.name} size={96} />
        <h2>{call.peer.name}</h2>
        <p className="muted-note">Incoming {isVideo ? "video" : "voice"} call…</p>
        <div className="incoming-actions">
          <button type="button" className="round danger" onClick={onDecline} aria-label="Decline call" title="Decline">
            <PhoneOffIcon width={26} height={26} />
          </button>
          <button type="button" className="round accept" onClick={onAccept} aria-label="Accept call" title="Accept" autoFocus>
            {isVideo ? <VideoIcon width={26} height={26} /> : <PhoneIcon width={26} height={26} />}
          </button>
        </div>
      </div>
    </div>
  );
}