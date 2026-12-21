import { useEffect, useRef, useState } from "react";
import { convoTitle, formatTime, otherMember } from "../utils.js";

export default function ChatWindow({
  convo, user, messages, hasMore, online, typingUserId, onLoadOlder, onSend, onTyping,
}) {
  const [text, setText] = useState("");
  const bottomRef = useRef(null);
  const prevLen = useRef(0);

  // scroll to bottom on first load and when a new message arrives (not when older ones are prepended)
  useEffect(() => {
    const grewBy = messages.length - prevLen.current;
    if (prevLen.current === 0 || grewBy === 1) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    prevLen.current = messages.length;
  }, [messages]);

  const other = otherMember(convo, user.id);
  const isOnline = !convo.isGroup && online.has(other?._id);
  const typer = convo.members.find((m) => m._id === typingUserId);

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText("");
  };

  return (
    <section className="chat">
      <header className="chat-head">
        <div>
          <div className="name">{convoTitle(convo, user.id)}</div>
          <div className="status">
            {typer ? `${typer.name} is typing...` : convo.isGroup ? `${convo.members.length} members` : isOnline ? "Online" : "Offline"}
          </div>
        </div>
      </header>

      <div className="messages">
        {hasMore && (
          <button className="load-more" onClick={onLoadOlder}>Load older messages</button>
        )}
        {messages.map((m) => {
          const mine = m.sender === user.id;
          return (
            <div key={m._id} className={`bubble-row ${mine ? "mine" : ""}`}>
              <div className="bubble">
                {convo.isGroup && !mine && (
                  <div className="sender">{convo.members.find((x) => x._id === m.sender)?.name}</div>
                )}
                <span>{m.text}</span>
                <span className="time">{formatTime(m.createdAt)}</span>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form className="composer" onSubmit={submit}>
        <input
          placeholder="Type a message"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onTyping();
          }}
        />
        <button>Send</button>
      </form>
    </section>
  );
}
