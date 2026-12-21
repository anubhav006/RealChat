import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api.js";
import useSocket from "../hooks/useSocket.js";
import Sidebar from "../components/Sidebar.jsx";
import ChatWindow from "../components/ChatWindow.jsx";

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

  const activeRef = useRef(null);
  const convosRef = useRef([]);
  const typingTimer = useRef(null);
  activeRef.current = activeId;
  convosRef.current = convos;

  const loadConvos = useCallback(async () => {
    const { data } = await api.get("/conversations");
    setConvos(data);
  }, []);

  useEffect(() => {
    loadConvos();
  }, [loadConvos]);

  const socketRef = useSocket(token, {
    onNewMessage: (msg) => {
      if (msg.conversationId === activeRef.current) {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      } else if (msg.sender !== user.id) {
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
    onTyping: ({ conversationId, userId }) => setTyping((t) => ({ ...t, [conversationId]: userId })),
    onStopTyping: ({ conversationId }) => setTyping((t) => ({ ...t, [conversationId]: null })),
    onOnlineUsers: (ids) => setOnline(new Set(ids)),
    onOnline: (id) => setOnline((s) => new Set(s).add(id)),
    onOffline: (id) =>
      setOnline((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      }),
  });

  const openConvo = async (id) => {
    setActiveId(id);
    setMessages([]);
    setHasMore(false);
    setUnread((u) => ({ ...u, [id]: 0 }));
    const { data } = await api.get(`/messages/${id}`, { params: { limit: PAGE } });
    if (activeRef.current !== id) return; // user switched chats meanwhile
    setMessages([...data.messages].reverse());
    setHasMore(data.messages.length === PAGE);
  };

  const loadOlder = async () => {
    if (!messages.length) return;
    const { data } = await api.get(`/messages/${activeId}`, {
      params: { limit: PAGE, cursor: messages[0].createdAt },
    });
    setMessages((prev) => [...[...data.messages].reverse(), ...prev]);
    setHasMore(data.messages.length === PAGE);
  };

  const sendMessage = (text) => {
    clearTimeout(typingTimer.current);
    socketRef.current?.emit("stop_typing", { conversationId: activeId });
    socketRef.current?.emit("send_message", { conversationId: activeId, text }, (res) => {
      if (res?.error) alert(res.error);
    });
  };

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

  const activeConvo = convos.find((c) => c._id === activeId);

  return (
    <div className="app">
      <Sidebar
        user={user}
        convos={convos}
        activeId={activeId}
        unread={unread}
        online={online}
        onSelect={openConvo}
        onStartChat={startChat}
        onLogout={onLogout}
      />
      {activeConvo ? (
        <ChatWindow
          key={activeConvo._id}
          convo={activeConvo}
          user={user}
          messages={messages}
          hasMore={hasMore}
          online={online}
          typingUserId={typing[activeId]}
          onLoadOlder={loadOlder}
          onSend={sendMessage}
          onTyping={emitTyping}
        />
      ) : (
        <div className="empty">Select a chat or search a user to start messaging</div>
      )}
    </div>
  );
}
