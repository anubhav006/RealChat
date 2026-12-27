import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { API_URL } from "../api.js";

const EVENTS = {
  new_message: "onNewMessage",
  user_typing: "onTyping",
  user_stop_typing: "onStopTyping",
  user_online: "onOnline",
  user_offline: "onOffline",
  online_users: "onOnlineUsers",
  messages_read: "onMessagesRead",
  message_deleted: "onMessageDeleted",
  conversation_created: "onConversationCreated",
  "call:incoming": "onCallIncoming",
  "call:accepted": "onCallAccepted",
  "call:signal": "onCallSignal",
  "call:rejected": "onCallRejected",
  "call:ended": "onCallEnded",
  "call:handled": "onCallHandled",
  connect: "onConnect",
  disconnect: "onDisconnect",
  connect_error: "onDisconnect",
};

export default function useSocket(token, handlers) {
  const socketRef = useRef(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers; // always call the latest handlers (no stale state)

  useEffect(() => {
    if (!token) return;
    const socket = io(API_URL, { auth: { token } });
    socketRef.current = socket;

    Object.entries(EVENTS).forEach(([event, name]) => {
      socket.on(event, (...args) => handlersRef.current[name]?.(...args));
    });

    return () => socket.disconnect();
  }, [token]);

  return socketRef;
}