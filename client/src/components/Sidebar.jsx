import { useEffect, useState } from "react";
import api from "../api.js";
import { convoTitle, formatListTime, otherMember } from "../utils.js";
import Avatar from "./Avatar.jsx";
import { CloseIcon, GroupIcon, LogoutIcon, SearchIcon } from "./icons.jsx";

export default function Sidebar({
  user, convos, activeId, unread, online, onSelect, onStartChat, onNewGroup, onLogout,
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const q = query.trim();

  useEffect(() => {
    if (!q) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get("/conversations/users", { params: { search: q } });
        setResults(data);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const start = (id) => {
    setQuery("");
    setResults([]);
    onStartChat(id);
  };

  const previewText = (c) => {
    const last = c.lastMessage;
    if (!last) return "No messages yet";
    if (last.deleted) return last.sender === user.id ? "You deleted this message" : "This message was deleted";
    let who = "";
    if (last.sender === user.id) who = "You: ";
    else if (c.isGroup) who = `${c.members.find((m) => m._id === last.sender)?.name?.split(" ")[0] || "Someone"}: `;
    return `${who}${last.text || (last.attachment?.url ? "Photo" : "")}`;
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-title">
          <h1>Messages</h1>
          <button className="icon-btn" onClick={onNewGroup} aria-label="New group" title="New group">
            <GroupIcon />
          </button>
        </div>
        <label className="search">
          <SearchIcon width={18} height={18} />
          <input
            placeholder="Find a person by name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Find a person"
          />
          {query && (
            <button type="button" className="icon-btn" onClick={() => setQuery("")} aria-label="Clear search">
              <CloseIcon width={16} height={16} />
            </button>
          )}
        </label>
      </div>

      <div className="list">
        {q ? (
          <>
            {!searching && results.length === 0 && (
              <p className="hint">No one matches “{q}”. Check the spelling or try their email.</p>
            )}
            {results.map((u) => (
              <button key={u._id} className="item" onClick={() => start(u._id)}>
                <Avatar name={u.name} online={online.has(u._id)} />
                <div className="meta">
                  <div className="row">
                    <span className="name">{u.name}</span>
                  </div>
                  <div className="preview">{u.email}</div>
                </div>
              </button>
            ))}
          </>
        ) : convos.length === 0 ? (
          <p className="hint">No chats yet. Find someone above to start your first conversation.</p>
        ) : (
          convos.map((c) => {
            const other = otherMember(c, user.id);
            const title = convoTitle(c, user.id);
            const last = c.lastMessage;
            const count = unread[c._id] || 0;
            return (
              <button
                key={c._id}
                className={`item ${c._id === activeId ? "active" : ""}`}
                onClick={() => onSelect(c._id)}
              >
                <Avatar name={title} online={!c.isGroup && online.has(other?._id)} />
                <div className="meta">
                  <div className="row">
                    <span className="name">{title}</span>
                    <span className="stamp">{formatListTime(last?.createdAt)}</span>
                  </div>
                  <div className="row">
                    <span className={`preview ${count ? "strong" : ""}`}>{previewText(c)}</span>
                    {count > 0 && <span className="badge">{count > 99 ? "99+" : count}</span>}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="me">
        <Avatar name={user.name} size={36} />
        <div className="me-meta">
          <span className="name">{user.name}</span>
          <span className="preview">{user.email}</span>
        </div>
        <button className="icon-btn" onClick={onLogout} aria-label="Log out" title="Log out">
          <LogoutIcon />
        </button>
      </div>
    </aside>
  );
}