import { useEffect, useState } from "react";
import api from "../api.js";
import { convoTitle, otherMember } from "../utils.js";

export default function Sidebar({ user, convos, activeId, unread, online, onSelect, onStartChat, onLogout }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (!query.trim()) return setResults([]);
    const t = setTimeout(async () => {
      const { data } = await api.get("/conversations/users", { params: { search: query } });
      setResults(data);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const start = (id) => {
    setQuery("");
    setResults([]);
    onStartChat(id);
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <strong>{user.name}</strong>
        <button className="link" onClick={onLogout}>Logout</button>
      </div>

      <input
        className="search"
        placeholder="Search users by name or email"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {query.trim() ? (
        <div className="list">
          {results.length === 0 && <p className="muted pad">No users found</p>}
          {results.map((u) => (
            <div key={u._id} className="item" onClick={() => start(u._id)}>
              <div className="avatar">{u.name[0]?.toUpperCase()}</div>
              <div className="meta">
                <div className="name">{u.name}</div>
                <div className="preview">{u.email}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="list">
          {convos.length === 0 && <p className="muted pad">No chats yet. Search a user above.</p>}
          {convos.map((c) => {
            const other = otherMember(c, user.id);
            const isOnline = !c.isGroup && online.has(other?._id);
            return (
              <div
                key={c._id}
                className={`item ${c._id === activeId ? "active" : ""}`}
                onClick={() => onSelect(c._id)}
              >
                <div className="avatar">
                  {convoTitle(c, user.id)[0]?.toUpperCase()}
                  {isOnline && <span className="dot" />}
                </div>
                <div className="meta">
                  <div className="name">{convoTitle(c, user.id)}</div>
                  <div className="preview">{c.lastMessage?.text || "No messages yet"}</div>
                </div>
                {unread[c._id] > 0 && <span className="badge">{unread[c._id]}</span>}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
