import { useEffect, useState } from "react";
import api from "../api.js";
import Avatar from "./Avatar.jsx";
import { CheckIcon, CloseIcon } from "./Icons.jsx";

export default function NewGroupModal({ onClose, onCreate }) {
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const q = query.trim();

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!q) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await api.get("/conversations/users", { params: { search: q } });
      setResults(data);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const isSelected = (u) => selected.some((x) => x._id === u._id);
  const toggle = (u) =>
    setSelected((prev) => (isSelected(u) ? prev.filter((x) => x._id !== u._id) : [...prev, u]));

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give the group a name.");
    if (selected.length < 2) return setError("Pick at least two people.");
    setCreating(true);
    setError("");
    try {
      await onCreate(name.trim(), selected.map((u) => u._id));
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Could not create the group. Try again.");
      setCreating(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="New group"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="modal-head">
          <h2>New group</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          <label className="field">
            <span>Group name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
          </label>

          {selected.length > 0 && (
            <div className="chips">
              {selected.map((u) => (
                <span key={u._id} className="chip">
                  {u.name}
                  <button type="button" onClick={() => toggle(u)} aria-label={`Remove ${u.name}`}>
                    <CloseIcon width={14} height={14} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <label className="field">
            <span>Add people</span>
            <input
              placeholder="Search by name or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <div className="pick-list">
            {q && results.length === 0 && <p className="muted-note">No one matches “{q}”.</p>}
            {results.map((u) => (
              <button type="button" key={u._id} className="person pick" onClick={() => toggle(u)}>
                <Avatar name={u.name} size={36} />
                <div className="person-meta">
                  <span className="name">{u.name}</span>
                  <span className="muted-note">{u.email}</span>
                </div>
                {isSelected(u) && <CheckIcon className="picked" />}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-foot">
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={creating}>
            {creating ? "Creating…" : `Create group${selected.length ? ` (${selected.length + 1})` : ""}`}
          </button>
        </div>
      </form>
    </div>
  );
}