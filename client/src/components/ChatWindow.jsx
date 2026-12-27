import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { convoTitle, dayLabel, formatTime, lastSeenLabel, otherMember, sameDay } from "../utils.js";
import Avatar from "./Avatar.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import EmojiPicker from "./EmojiPicker.jsx";
import GroupInfo from "./GroupInfo.jsx";
import ImageViewer from "./ImageViewer.jsx";
import {
  BackIcon, CloseIcon, ImageIcon, InfoIcon, PhoneIcon, ReplyIcon, SendIcon, SmileIcon, TrashIcon, VideoIcon,
} from "./Icons.jsx";

const MAX_IMAGE = 5 * 1024 * 1024; // keep in sync with the server limit
const DELETE_WINDOW_MS = 48 * 60 * 60 * 1000; // keep in sync with the server

const formatSize = (b) => (b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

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
  onBack, onLoadOlder, onSend, onDelete, onTyping, onCall, callBusy,
}) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState(null); // { file, preview }
  const [replyingTo, setReplyingTo] = useState(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [viewer, setViewer] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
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

  // free the preview URL when the picked image changes or the chat closes
  useEffect(() => () => picked && URL.revokeObjectURL(picked.preview), [picked]);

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

  const pickFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) return setError("Choose a JPG, PNG, GIF or WebP image.");
    if (file.size > MAX_IMAGE) return setError("That image is too large (max 5 MB).");
    setError("");
    setPicked({ file, preview: URL.createObjectURL(file) });
    inputRef.current?.focus();
  };

  const insertEmoji = (emoji) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + emoji.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const nameOf = (id) =>
    id === user.id ? "You" : convo.members.find((x) => x._id === id)?.name || "Someone";
  const snippet = (m) => (m.deleted ? "This message was deleted" : m.text || (m.attachment?.url ? "Photo" : ""));

  const startReply = (m) => {
    setReplyingTo(m);
    inputRef.current?.focus();
  };

  const jumpTo = (id) => {
    const el = listRef.current?.querySelector(`[data-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1300);
  };

  const doDelete = async () => {
    const id = confirmId;
    setConfirmId(null);
    try {
      await onDelete(id);
    } catch (err) {
      setError(err.message || "Could not delete the message.");
    }
  };

  const other = otherMember(convo, user.id);
  const title = convoTitle(convo, user.id);
  const isOnline = !convo.isGroup && online.has(other?._id);
  const typer = convo.members.find((m) => m._id === typingUserId);
  const memberNames = convo.members.map((m) => (m._id === user.id ? "You" : m.name)).join(", ");
  const statusText = typer
    ? `${typer.name} is typing…`
    : convo.isGroup
    ? memberNames
    : isOnline
    ? "Online"
    : lastSeenLabel(other?.lastSeen);

  const canSend = !sending && (text.trim() || picked);

  const submit = async (e) => {
    e?.preventDefault();
    if (!canSend) return;
    setSending(true);
    setError("");
    try {
      await onSend({ text, file: picked?.file, replyTo: replyingTo?._id });
      setText("");
      setPicked(null);
      setReplyingTo(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not send. Try again.");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) submit(e);
    if (e.key === "Escape") {
      setReplyingTo(null);
      setShowEmoji(false);
    }
  };

  const items = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const mine = m.sender === user.id;
    const first = breaksGroup(prev, m);
    const last = breaksGroup(m, next);
    const deleted = !!m.deleted;
    const read = mine && convo.members.filter((x) => x._id !== user.id).every((x) => m.readBy?.includes(x._id));
    const img = !deleted && m.attachment?.url ? m.attachment : null;
    const canDelete = mine && !deleted && Date.now() - new Date(m.createdAt) < DELETE_WINDOW_MS;

    if (!prev || !sameDay(prev.createdAt, m.createdAt)) {
      items.push(
        <div key={`day-${m._id}`} className="day"><span>{dayLabel(m.createdAt)}</span></div>
      );
    }

    const actions = !deleted && (
      <div className="msg-actions">
        <button type="button" className="icon-btn" onClick={() => startReply(m)} aria-label="Reply" title="Reply">
          <ReplyIcon width={16} height={16} />
        </button>
        {canDelete && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setConfirmId(m._id)}
            aria-label="Delete for everyone"
            title="Delete for everyone"
          >
            <TrashIcon width={16} height={16} />
          </button>
        )}
      </div>
    );

    items.push(
      <div
        key={m._id}
        data-id={m._id}
        className={`msg ${mine ? "mine" : "theirs"} ${first ? "first" : ""} ${last ? "last" : ""}`}
      >
        {convo.isGroup && !mine && first && (
          <span className="sender">{nameOf(m.sender)}</span>
        )}
        <div className="bubble-row">
          {mine && actions}
          <div className={`bubble ${img ? "has-image" : ""} ${deleted ? "deleted" : ""}`}>
            {deleted ? (
              mine ? "You deleted this message" : "This message was deleted"
            ) : (
              <>
                {m.replyTo && (
                  <button type="button" className="quote" onClick={() => jumpTo(m.replyTo._id)}>
                    <span className="quote-name">{nameOf(m.replyTo.sender)}</span>
                    <span className="quote-text">{snippet(m.replyTo)}</span>
                  </button>
                )}
                {img && (
                  <button
                    type="button"
                    className="img-btn"
                    onClick={() => setViewer(img.url)}
                    style={img.width && img.height ? { aspectRatio: `${img.width} / ${img.height}` } : undefined}
                    aria-label="Open photo"
                  >
                    <img src={img.url} alt="Shared photo" loading="lazy" />
                  </button>
                )}
                {m.text && <span className={img ? "caption" : ""}>{m.text}</span>}
              </>
            )}
          </div>
          {!mine && actions}
        </div>
        {last && (
          <span className="time">
            {formatTime(m.createdAt)}
            {mine && !deleted && <Ticks read={read} />}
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
          <div className={`status ${typer ? "typing" : ""}`}>{statusText}</div>
        </div>
        {!convo.isGroup && (
          <>
            <button
              className="icon-btn"
              onClick={() => onCall("audio")}
              disabled={callBusy}
              aria-label="Voice call"
              title="Voice call"
            >
              <PhoneIcon />
            </button>
            <button
              className="icon-btn"
              onClick={() => onCall("video")}
              disabled={callBusy}
              aria-label="Video call"
              title="Video call"
            >
              <VideoIcon />
            </button>
          </>
        )}
        {convo.isGroup && (
          <button className="icon-btn" onClick={() => setShowInfo(true)} aria-label="Group info" title="Group info">
            <InfoIcon />
          </button>
        )}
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

      {replyingTo && (
        <div className="reply-bar">
          <div className="reply-meta">
            <span className="quote-name">Replying to {nameOf(replyingTo.sender)}</span>
            <span className="quote-text">{snippet(replyingTo)}</span>
          </div>
          <button type="button" className="icon-btn" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
            <CloseIcon />
          </button>
        </div>
      )}

      {picked && (
        <div className="attach-preview">
          <img src={picked.preview} alt="Selected" />
          <div className="attach-meta">
            <span className="name">{picked.file.name}</span>
            <span className="muted-note">{formatSize(picked.file.size)}</span>
          </div>
          <button type="button" className="icon-btn" onClick={() => setPicked(null)} aria-label="Remove image">
            <CloseIcon />
          </button>
        </div>
      )}
      {error && <p className="composer-error" role="alert">{error}</p>}

      <form className="composer" onSubmit={submit}>
        {showEmoji && <EmojiPicker onPick={insertEmoji} onClose={() => setShowEmoji(false)} />}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={pickFile}
          hidden
        />
        <button
          type="button"
          className="icon-btn attach emoji-toggle"
          onClick={() => setShowEmoji((v) => !v)}
          aria-label="Emoji"
          title="Emoji"
          aria-expanded={showEmoji}
        >
          <SmileIcon />
        </button>
        <button
          type="button"
          className="icon-btn attach"
          onClick={() => fileRef.current?.click()}
          aria-label="Attach an image"
          title="Attach an image"
        >
          <ImageIcon />
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          placeholder={picked ? "Add a caption (optional)" : `Message ${convo.isGroup ? "the group" : title}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onTyping();
          }}
          onKeyDown={onKeyDown}
          aria-label="Message"
        />
        <button className="send" disabled={!canSend} aria-label="Send message" title="Send (Enter)">
          {sending ? <span className="spin" /> : <SendIcon />}
        </button>
      </form>

      {showInfo && <GroupInfo convo={convo} user={user} online={online} onClose={() => setShowInfo(false)} />}
      {viewer && <ImageViewer url={viewer} onClose={() => setViewer(null)} />}
      {confirmId && (
        <ConfirmDialog
          title="Delete message?"
          message="This removes it for everyone in the chat. You can't undo this."
          confirmLabel="Delete"
          danger
          onConfirm={doDelete}
          onCancel={() => setConfirmId(null)}
        />
      )}
    </section>
  );
}