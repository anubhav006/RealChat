import { useEffect } from "react";
import Avatar from "./Avatar.jsx";
import { CloseIcon } from "./icons.jsx";

export default function GroupInfo({ convo, user, online, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Group info"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>Group info</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        <div className="group-hero">
          <Avatar name={convo.name || "Group"} size={72} />
          <h3>{convo.name}</h3>
          <p className="muted-note">{convo.members.length} members</p>
        </div>

        <ul className="people">
          {convo.members.map((m) => (
            <li key={m._id} className="person">
              <Avatar name={m.name} size={38} online={online.has(m._id)} />
              <div className="person-meta">
                <span className="name">{m._id === user.id ? `${m.name} (You)` : m.name}</span>
                <span className="muted-note">{online.has(m._id) ? "Online" : "Offline"}</span>
              </div>
              {m._id === convo.admin && <span className="tag">Admin</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}