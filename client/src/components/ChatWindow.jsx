import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { convoTitle, dayLabel, formatTime, lastSeenLabel, otherMember, sameDay } from "../utils.js";
import Avatar from "./Avatar.jsx";
import { BackIcon, SendIcon } from "./Icons.jsx";

const Ticks = ({ read }) => (
  <svg className={`ticks ${read ? "read" : ""}`} width="16" height="16" viewBox="0 0 18 18" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label={read ? "Read" : "Sent"}>
    {read ? (<><path d="M1 9.5l3.5 3.5L12 5.5" /><path d="M7 12.5l1.5 1.5L17 5.5" /></>) : (<path d="M4 9.5l3.5 3.5L14 5.5" />)}
  </svg>
);

const GROUP_GAP_MS = 5 * 60 * 1000;
const breaksGroup = (a, b) =>
  !a || !b || a.sender !== b.sender || !sameDay(a.createdAt, b.createdAt) ||
  new Date(b.createdAt) - new Date(a.createdAt) > GROUP_GAP_MS;

export default function ChatWindow({
  convo, user, messages, hasMore, loading, online, typingUserId,
  onBack, onLoadOlder, onSend, onTyping,
}) {
  const [text, setText] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const prevLen = useRef(0);
  const restore = useRef(null);

  // Keep scroll position sensible: jump to bottom on open / new message,
  // keep the reader's place when older messages are prepended.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (restore.current && messages[0]?._id !== restore.current.firstId) {
      el.scrollTop = el.scrollHeight - restore.current.height;
      restore.current = null;
    } else {
      const grewBy = messages.length - prevLen.current;
      if (prevLen.current === 0 || grewBy === 1) {
        el.scrollTo({ top: el.scrollHeight, behavior: prevLen.current === 0 ? "auto" : "smooth" });
      }
    }
    prevLen.current = messages.length;
  }, [messages]);

  // auto-grow textarea
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const loadOlder = async () => {
    const el = listRef.current;
    restore.current = { height: el.scrollHeight, firstId: messages[0]?._id };
    setLoadingOlder(true);
    try {
      await onLoadOlder();
    } finally {
      setLoadingOlder(false);
      setTimeout(() => (restore.current = null), 150);
    }
  };

  const other = otherMember(convo, user.id);
  const title = convoTitle(convo, user.id);
  const isOnline = !convo.isGroup && online.has(other?._id);
  const typer = convo.members.find((m) => m._id === typingUserId);

  const submit = (e) => {
    e?.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText("");
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) submit(e);
  };

  const items = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const mine = m.sender === user.id;
    const first = breaksGroup(prev, m);
    const last = breaksGroup(m, next);
    const read = mine && convo.members.filter((x) => x._id !== user.id).every((x) => m.readBy?.includes(x._id));

    if (!prev || !sameDay(prev.createdAt, m.createdAt)) {
      items.push(
        <div key={`day-${m._id}`} className="day"><span>{dayLabel(m.createdAt)}</span></div>
      );
    }
    items.push(
      <div key={m._id} className={`msg ${mine ? "mine" : "theirs"} ${first ? "first" : ""} ${last ? "last" : ""}`}>
        {convo.isGroup && !mine && first && (
          <span className="sender">{convo.members.find((x) => x._id === m.sender)?.name}</span>
        )}
        <div className="bubble">{m.text}</div>
        {last && (
          <span className="time">
            {formatTime(m.createdAt)}
            {mine && <Ticks read={read} />}
          </span>
        )}
      </div>
    );
  });

  return (
    <section className="chat">
      <header className="chat-head">
        <button className="icon-btn back" onClick={onBack} aria-label="Back to chats">
          <BackIcon />
        </button>
        <Avatar name={title} online={isOnline} size={40} />
        <div className="head-meta">
          <div className="name">{title}</div>
          <div className={`status ${typer ? "typing" : ""}`}>
            {typer
              ? `${typer.name} is typing…`
              : convo.isGroup
              ? `${convo.members.length} members`
              : isOnline
              ? "Online"
              : lastSeenLabel(other?.lastSeen)}
          </div>
        </div>
      </header>

      <div className="messages" ref={listRef}>
        {hasMore && !loading && (
          <button className="load-older" onClick={loadOlder} disabled={loadingOlder}>
            {loadingOlder ? "Loading…" : "Show earlier messages"}
          </button>
        )}

        {loading && (
          <div className="skeletons" aria-label="Loading messages">
            <div className="sk theirs" style={{ width: "46%" }} />
            <div className="sk mine" style={{ width: "34%" }} />
            <div className="sk theirs" style={{ width: "58%" }} />
            <div className="sk mine" style={{ width: "28%" }} />
          </div>
        )}

        {!loading && messages.length === 0 && (
          <p className="empty-thread">No messages yet. Say hello to {convo.isGroup ? "the group" : title}.</p>
        )}

        {items}

        {typer && (
          <div className="msg theirs first last">
            <div className="bubble typing-bubble" aria-label={`${typer.name} is typing`}>
              <i /><i /><i />
            </div>
          </div>
        )}
      </div>

      <form className="composer" onSubmit={submit}>
        <textarea
          ref={inputRef}
          rows={1}
          placeholder={`Message ${convo.isGroup ? "the group" : title}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onTyping();
          }}
          onKeyDown={onKeyDown}
          aria-label="Message"
        />
        <button className="send" disabled={!text.trim()} aria-label="Send message" title="Send (Enter)">
          <SendIcon />
        </button>
      </form>
    </section>
  );
}