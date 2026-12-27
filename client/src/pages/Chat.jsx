import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api.js";
import useSocket from "../hooks/useSocket.js";
import useCall from "../hooks/useCall.js";
import { otherMember } from "../utils.js";
import Sidebar from "../components/Sidebar.jsx";
import ChatWindow from "../components/ChatWindow.jsx";
import NewGroupModal from "../components/NewGroupModal.jsx";
import IncomingCall from "../components/IncomingCall.jsx";
import CallScreen from "../components/CallScreen.jsx";

const PAGE = 20;

export default function Chat({ session, onLogout }) {
  const { token, user } = session;
  const [convos, setConvos] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [online, setOnline] = useState(new Set());
  const [typing, setTyping] = useState({});
  const [unread, setUnread] = useState({});
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [connected, setConnected] = useState(true);
  const [showNewGroup, setShowNewGroup] = useState(false);

  const activeRef = useRef(null);
  const convosRef = useRef([]);
  const typingTimer = useRef(null);
  activeRef.current = activeId;
  convosRef.current = convos;

  const loadConvos = useCallback(async () => {
    const { data } = await api.get("/conversations");
    setConvos(data);
    // unread counts come from the database, so they survive refresh and logout
    setUnread(
      Object.fromEntries(data.map((c) => [c._id, c._id === activeRef.current ? 0 : c.unread || 0]))
    );
  }, []);

  useEffect(() => {
    loadConvos();
  }, [loadConvos]);

  function markRead(conversationId) {
    socketRef.current?.emit("mark_read", { conversationId });
  }

  // when you come back to this window, mark the open chat as read
  useEffect(() => {
    const onFocus = () => activeRef.current && markRead(activeRef.current);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // useCall must come before useSocket: it needs the socket only when events fire (via the getter)
  const callApi = useCall({ getSocket: () => socketRef.current });

  const socketRef = useSocket(token, {
    ...callApi.handlers,
    onNewMessage: (msg) => {
      const fromOther = msg.sender !== user.id;
      if (msg.conversationId === activeRef.current) {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
        if (fromOther && document.hasFocus()) markRead(msg.conversationId);
        else if (fromOther) setUnread((u) => ({ ...u, [msg.conversationId]: (u[msg.conversationId] || 0) + 1 }));
      } else if (fromOther) {
        setUnread((u) => ({ ...u, [msg.conversationId]: (u[msg.conversationId] || 0) + 1 }));
      }
      setTyping((t) => ({ ...t, [msg.conversationId]: null }));

      const known = convosRef.current.find((c) => c._id === msg.conversationId);
      if (!known) {
        loadConvos(); // someone started a new chat with us
      } else {
        setConvos((prev) => [
          { ...known, lastMessage: msg },
          ...prev.filter((c) => c._id !== msg.conversationId),
        ]);
      }
    },
    onMessagesRead: ({ conversationId, userId }) => {
      if (userId === user.id) {
        setUnread((u) => ({ ...u, [conversationId]: 0 })); // I read it on another device/tab
        return;
      }
      if (conversationId !== activeRef.current) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.sender === user.id && !m.readBy?.includes(userId)
            ? { ...m, readBy: [...(m.readBy || []), userId] }
            : m
        )
      );
    },
    onMessageDeleted: ({ messageId }) => {
      const wipe = (m) => ({ ...m, text: "", attachment: undefined, deleted: true });
      setMessages((prev) =>
        prev.map((m) =>
          m._id === messageId
            ? wipe(m)
            : m.replyTo?._id === messageId
            ? { ...m, replyTo: wipe(m.replyTo) }
            : m
        )
      );
      setConvos((prev) =>
        prev.map((c) => (c.lastMessage?._id === messageId ? { ...c, lastMessage: wipe(c.lastMessage) } : c))
      );
    },
    onConversationCreated: () => loadConvos(), // added to a new chat or group
    onTyping: ({ conversationId, userId }) => setTyping((t) => ({ ...t, [conversationId]: userId })),
    onStopTyping: ({ conversationId }) => setTyping((t) => ({ ...t, [conversationId]: null })),
    onConnect: () => setConnected(true),
    onDisconnect: () => {
      setConnected(false);
      callApi.onSocketLost();
    },
    onOnlineUsers: (ids) => setOnline(new Set(ids)),
    onOnline: (id) => setOnline((s) => new Set(s).add(id)),
    onOffline: ({ userId, lastSeen }) => {
      setOnline((s) => {
        const next = new Set(s);
        next.delete(userId);
        return next;
      });
      setConvos((prev) =>
        prev.map((c) => ({
          ...c,
          members: c.members.map((m) => (m._id === userId ? { ...m, lastSeen } : m)),
        }))
      );
    },
  });

  const openConvo = async (id) => {
    setActiveId(id);
    setMessages([]);
    setHasMore(false);
    setLoadingMsgs(true);
    setUnread((u) => ({ ...u, [id]: 0 }));
    try {
      const { data } = await api.get(`/messages/${id}`, { params: { limit: PAGE } });
      if (activeRef.current !== id) return; // user switched chats meanwhile
      setMessages([...data.messages].reverse());
      setHasMore(data.messages.length === PAGE);
      markRead(id);
    } finally {
      if (activeRef.current === id) setLoadingMsgs(false);
    }
  };

  const loadOlder = async () => {
    if (!messages.length) return;
    const { data } = await api.get(`/messages/${activeId}`, {
      params: { limit: PAGE, cursor: messages[0].createdAt },
    });
    setMessages((prev) => [...[...data.messages].reverse(), ...prev]);
    setHasMore(data.messages.length === PAGE);
  };

  // throws on failure so the composer can show the error and keep the user's text
  const sendMessage = async ({ text, file, replyTo }) => {
    let attachment;
    if (file) {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post("/upload", form);
      attachment = data;
    }
    clearTimeout(typingTimer.current);
    socketRef.current?.emit("stop_typing", { conversationId: activeId });
    await new Promise((resolve, reject) => {
      socketRef.current
        .timeout(10000)
        .emit("send_message", { conversationId: activeId, text, attachment, replyTo }, (err, res) => {
          if (err) return reject(new Error("The server did not respond. Check your connection."));
          if (res?.error) return reject(new Error(res.error));
          resolve();
        });
    });
  };

  // delete for everyone (only your own recent messages, the server enforces it)
  const deleteMessage = (messageId) =>
    new Promise((resolve, reject) => {
      socketRef.current.timeout(10000).emit("delete_message", { messageId }, (err, res) => {
        if (err) return reject(new Error("The server did not respond. Check your connection."));
        if (res?.error) return reject(new Error(res.error));
        resolve();
      });
    });

  const emitTyping = () => {
    socketRef.current?.emit("typing", { conversationId: activeId });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socketRef.current?.emit("stop_typing", { conversationId: activeId });
    }, 1500);
  };

  const startChat = async (otherUserId) => {
    const { data } = await api.post("/conversations", { userIds: [otherUserId] });
    await loadConvos();
    openConvo(data._id);
  };

  const createGroup = async (name, userIds) => {
    const { data } = await api.post("/conversations", { isGroup: true, name, userIds });
    await loadConvos();
    openConvo(data._id);
  };

  const activeConvo = convos.find((c) => c._id === activeId);

  const startCall = (kind) => {
    const peer = otherMember(activeConvo, user.id);
    callApi.startCall(activeConvo._id, { _id: peer._id, name: peer.name }, kind);
  };

  return (
    <div className={`app ${activeConvo ? "has-active" : ""}`}>
      <Sidebar
        user={user}
        convos={convos}
        activeId={activeId}
        unread={unread}
        online={online}
        onSelect={openConvo}
        onStartChat={startChat}
        onNewGroup={() => setShowNewGroup(true)}
        onLogout={onLogout}
      />
      {activeConvo ? (
        <ChatWindow
          key={activeConvo._id}
          convo={activeConvo}
          user={user}
          messages={messages}
          hasMore={hasMore}
          loading={loadingMsgs}
          onBack={() => setActiveId(null)}
          online={online}
          typingUserId={typing[activeId]}
          onLoadOlder={loadOlder}
          onSend={sendMessage}
          onDelete={deleteMessage}
          onCall={startCall}
          callBusy={!!callApi.call}
          onTyping={emitTyping}
        />
      ) : (
        <div className="empty">
          <h2>Pick a conversation</h2>
          <p>Choose a chat from the list, or find someone by name or email to start a new one.</p>
        </div>
      )}
      {showNewGroup && (
        <NewGroupModal onClose={() => setShowNewGroup(false)} onCreate={createGroup} />
      )}
      {callApi.call?.direction === "in" && callApi.call.status === "ringing" ? (
        <IncomingCall call={callApi.call} onAccept={callApi.accept} onDecline={callApi.decline} />
      ) : callApi.call ? (
        <CallScreen
          call={callApi.call}
          localStream={callApi.localStream}
          remoteStream={callApi.remoteStream}
          onHangup={callApi.hangup}
          onToggleMute={callApi.toggleMute}
          onToggleCamera={callApi.toggleCamera}
        />
      ) : null}
      {callApi.notice && (
        <div className="banner notice" role="status">{callApi.notice}</div>
      )}
      {!connected && (
        <div className="banner" role="status">Connection lost. Reconnecting…</div>
      )}
    </div>
  );
}