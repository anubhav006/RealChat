import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";

import authRoutes from "./src/routes/auth.js";
import messageRoutes from "./src/routes/message.js";
import conversationRoutes from "./src/routes/conversation.js";
import Message from "./src/models/Message.js";
import Conversation from "./src/models/Conversation.js";

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/conversations", conversationRoutes);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL } });

// 1. Authenticate every socket connection
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    socket.userId = jwt.verify(token, process.env.JWT_SECRET).id;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

const onlineUsers = new Map(); // userId -> Set of socket ids (move to Redis later)

io.on("connection", async (socket) => {
  const { userId } = socket;

  // presence
  if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
  onlineUsers.get(userId).add(socket.id);
  io.emit("user_online", userId);

  // auto-join all of this user's conversation rooms
  const convos = await Conversation.find({ members: userId }).select("_id");
  convos.forEach((c) => socket.join(c._id.toString()));

  socket.on("send_message", async ({ conversationId, text }, ack) => {
    // verify membership, never trust the client
    const convo = await Conversation.findOne({ _id: conversationId, members: userId });
    if (!convo) return ack?.({ error: "Not a member" });

    const message = await Message.create({ conversationId, sender: userId, text, readBy: [userId] });
    await Conversation.findByIdAndUpdate(conversationId, { lastMessage: message._id });

    io.to(conversationId).emit("new_message", message);
    ack?.({ ok: true, message });
  });

  socket.on("typing", ({ conversationId }) => {
    socket.to(conversationId).emit("user_typing", { conversationId, userId });
  });

  socket.on("stop_typing", ({ conversationId }) => {
    socket.to(conversationId).emit("user_stop_typing", { conversationId, userId });
  });

  socket.on("disconnect", () => {
    const sockets = onlineUsers.get(userId);
    sockets.delete(socket.id);
    if (sockets.size === 0) {
      onlineUsers.delete(userId);
      io.emit("user_offline", userId);
    }
  });
});

mongoose.connect(process.env.MONGO_URI).then(() => {
  server.listen(process.env.PORT, () => console.log(`Server running on port ${process.env.PORT}`));
});
