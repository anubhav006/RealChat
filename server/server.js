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
import uploadRoutes from "./src/routes/upload.js";
import callRoutes from "./src/routes/calls.js";
import Message from "./src/models/Message.js";
import Conversation from "./src/models/Conversation.js";
import User from "./src/models/User.js";

process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/calls", callRoutes);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL } });
app.set("io", io); // controllers use this to push live events

// Authenticate every socket connection
io.use((socket, next) => {
  try {
    socket.userId = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET).id;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

// Only accept attachments that really live in OUR Cloudinary account
const validAttachment = (a) => {
  if (!a || typeof a.url !== "string") return null;
  const prefix = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/`;
  if (!a.url.startsWith(prefix)) return null;
  return {
    url: a.url,
    kind: "image",
    width: Number.isFinite(a.width) ? a.width : undefined,
    height: Number.isFinite(a.height) ? a.height : undefined,
  };
};

const DELETE_WINDOW_MS = 48 * 60 * 60 * 1000; // "delete for everyone" allowed for 48 hours

const onlineUsers = new Map(); // userId -> Set of socket ids (move to Redis later)

// ---------- calls (1-to-1). The server only relays WebRTC setup messages; audio/video is peer-to-peer ----------
const RING_TIMEOUT_MS = Number(process.env.CALL_RING_TIMEOUT_MS) || 45000;
const calls = new Map(); // callId -> call
const userCalls = new Map(); // userId -> callId (a user can be in one call at a time)

const removeCall = (call) => {
  clearTimeout(call.timer);
  calls.delete(call.callId);
  if (userCalls.get(call.callerId) === call.callId) userCalls.delete(call.callerId);
  if (userCalls.get(call.calleeId) === call.callId) userCalls.delete(call.calleeId);
};

// end a call and tell the other side(s); `byUserId` is the person who ended it (not notified)
const endCall = (callId, reason = "ended", byUserId = null) => {
  const call = calls.get(callId);
  if (!call) return;
  removeCall(call);
  const tell = (uid, socketId) => {
    if (uid === byUserId) return;
    // if the callee never answered, every one of their tabs is still ringing
    io.to(socketId || `user:${uid}`).emit("call:ended", { callId, reason });
  };
  tell(call.callerId, call.callerSocketId);
  tell(call.calleeId, call.calleeSocketId);
};

// accept only well-formed WebRTC messages of a sane size, and forward a clean copy
const cleanSignal = (d) => {
  if (!d || typeof d !== "object") return null;
  const desc = d.description;
  if (desc && ["offer", "answer"].includes(desc.type) && typeof desc.sdp === "string" && desc.sdp.length < 20000) {
    return { description: { type: desc.type, sdp: desc.sdp } };
  }
  const c = d.candidate;
  if (c && typeof c.candidate === "string" && c.candidate.length < 2000) {
    return {
      candidate: {
        candidate: c.candidate,
        sdpMid: typeof c.sdpMid === "string" ? c.sdpMid : null,
        sdpMLineIndex: Number.isInteger(c.sdpMLineIndex) ? c.sdpMLineIndex : null,
        usernameFragment: typeof c.usernameFragment === "string" ? c.usernameFragment : undefined,
      },
    };
  }
  return null;
};

// Each user has a personal room "user:<id>". We emit to members' personal rooms,
// so brand-new conversations work instantly without joining rooms manually.
io.on("connection", (socket) => {
  const { userId } = socket;
  socket.join(`user:${userId}`);

  const wasOffline = !onlineUsers.has(userId);
  if (wasOffline) onlineUsers.set(userId, new Set());
  onlineUsers.get(userId).add(socket.id);

  socket.emit("online_users", [...onlineUsers.keys()]);
  if (wasOffline) socket.broadcast.emit("user_online", userId);

  socket.on("send_message", async ({ conversationId, text, attachment, replyTo } = {}, ack) => {
    try {
      const body = typeof text === "string" ? text.trim() : "";
      const file = validAttachment(attachment);
      if (!body && !file) return ack?.({ error: "Empty message" });
      if (body.length > 4000) return ack?.({ error: "Message is too long" });

      // verify membership, never trust the client
      const convo = await Conversation.findOne({ _id: conversationId, members: userId }).select("members");
      if (!convo) return ack?.({ error: "Not a member" });

      // a reply must point at a message from the SAME conversation
      let replyId;
      if (replyTo && mongoose.isValidObjectId(replyTo)) {
        const quoted = await Message.findOne({ _id: replyTo, conversationId }).select("_id");
        if (quoted) replyId = quoted._id;
      }

      const message = await Message.create({
        conversationId,
        sender: userId,
        text: body,
        attachment: file || undefined,
        replyTo: replyId,
        readBy: [userId],
      });
      await message.populate("replyTo", "sender text attachment deleted");
      await Conversation.findByIdAndUpdate(conversationId, { lastMessage: message._id });

      convo.members.forEach((m) => io.to(`user:${m}`).emit("new_message", message));
      ack?.({ ok: true });
    } catch (err) {
      console.error(err);
      ack?.({ error: "Failed to send" });
    }
  });

  // delete for everyone: only the sender, only recent messages
  socket.on("delete_message", async ({ messageId } = {}, ack) => {
    try {
      if (!mongoose.isValidObjectId(messageId)) return ack?.({ error: "Invalid message" });

      const message = await Message.findOneAndUpdate(
        {
          _id: messageId,
          sender: userId,
          deleted: { $ne: true },
          createdAt: { $gte: new Date(Date.now() - DELETE_WINDOW_MS) },
        },
        { $set: { deleted: true, text: "" }, $unset: { attachment: 1 } },
        { new: true }
      );
      if (!message) return ack?.({ error: "You can only delete your own messages from the last 48 hours" });

      const convo = await Conversation.findById(message.conversationId).select("members").lean();
      convo?.members.forEach((m) =>
        io.to(`user:${m}`).emit("message_deleted", {
          conversationId: String(message.conversationId),
          messageId: String(message._id),
        })
      );
      ack?.({ ok: true });
    } catch (err) {
      console.error(err);
      ack?.({ error: "Failed to delete" });
    }
  });

  // ----- call signaling -----
  socket.on("call:invite", async ({ callId, conversationId, kind } = {}, ack) => {
    try {
      if (typeof callId !== "string" || callId.length > 64 || !["audio", "video"].includes(kind)) {
        return ack?.({ error: "Invalid call request" });
      }
      // only direct chats, and only between the two members
      const convo = await Conversation.findOne({ _id: conversationId, members: userId, isGroup: false })
        .select("members")
        .lean();
      if (!convo) return ack?.({ error: "You can only call people in a direct chat" });
      const calleeId = convo.members.map(String).find((m) => m !== userId);
      if (!calleeId) return ack?.({ error: "Could not find who to call" });
      const caller = await User.findById(userId).select("name").lean();

      // checked after the awaits above so two simultaneous invites can't both succeed
      if (calls.has(callId)) return ack?.({ error: "Invalid call request" });
      if (userCalls.has(userId)) return ack?.({ error: "You are already in a call" });
      if (!onlineUsers.has(calleeId)) return ack?.({ error: "They are offline right now" });
      if (userCalls.has(calleeId)) return ack?.({ error: "They are on another call" });

      const call = {
        callId,
        conversationId: String(conversationId),
        callerId: userId,
        calleeId,
        kind,
        callerSocketId: socket.id,
        calleeSocketId: null,
        status: "ringing",
        timer: setTimeout(() => endCall(callId, "timeout"), RING_TIMEOUT_MS),
      };
      calls.set(callId, call);
      userCalls.set(userId, callId);
      userCalls.set(calleeId, callId);

      io.to(`user:${calleeId}`).emit("call:incoming", {
        callId,
        conversationId: call.conversationId,
        kind,
        from: { _id: userId, name: caller?.name || "Someone" },
      });
      ack?.({ ok: true });
    } catch (err) {
      console.error(err);
      ack?.({ error: "Could not start the call" });
    }
  });

  socket.on("call:accept", ({ callId } = {}) => {
    const call = calls.get(callId);
    if (!call || call.calleeId !== userId || call.status !== "ringing") return;
    clearTimeout(call.timer);
    call.status = "active";
    call.calleeSocketId = socket.id;
    socket.to(`user:${userId}`).emit("call:handled", { callId }); // other tabs stop ringing
    io.to(call.callerSocketId).emit("call:accepted", { callId });
  });

  socket.on("call:reject", ({ callId, reason } = {}) => {
    const call = calls.get(callId);
    if (!call || call.calleeId !== userId || call.status !== "ringing") return;
    removeCall(call);
    socket.to(`user:${userId}`).emit("call:handled", { callId });
    io.to(call.callerSocketId).emit("call:rejected", { callId, reason: reason === "busy" ? "busy" : "declined" });
  });

  socket.on("call:signal", ({ callId, data } = {}) => {
    const call = calls.get(callId);
    if (!call || call.status !== "active") return;
    let target;
    if (socket.id === call.callerSocketId) target = call.calleeSocketId;
    else if (socket.id === call.calleeSocketId) target = call.callerSocketId;
    else return; // not one of the two connected sockets of this call
    const clean = cleanSignal(data);
    if (clean && target) io.to(target).emit("call:signal", { callId, data: clean });
  });

  socket.on("call:end", ({ callId } = {}) => {
    const call = calls.get(callId);
    if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;
    endCall(callId, "ended", userId);
  });

  socket.on("mark_read", async ({ conversationId } = {}) => {
    try {
      const convo = await Conversation.findOne({ _id: conversationId, members: userId })
        .select("members")
        .lean();
      if (!convo) return;
      const res = await Message.updateMany(
        { conversationId, sender: { $ne: userId }, readBy: { $ne: userId } },
        { $addToSet: { readBy: userId } }
      );
      if (res.modifiedCount > 0) {
        convo.members.forEach((m) =>
          io.to(`user:${m}`).emit("messages_read", { conversationId, userId })
        );
      }
    } catch (err) {
      console.error(err);
    }
  });

  const relayTyping = (event) => async ({ conversationId } = {}) => {
    try {
      const convo = await Conversation.findOne({ _id: conversationId, members: userId })
        .select("members")
        .lean();
      if (!convo) return;
      convo.members
        .filter((m) => String(m) !== userId)
        .forEach((m) => io.to(`user:${m}`).emit(event, { conversationId, userId }));
    } catch {}
  };
  socket.on("typing", relayTyping("user_typing"));
  socket.on("stop_typing", relayTyping("user_stop_typing"));

  socket.on("disconnect", () => {
    // hang up any call this socket was part of
    for (const call of [...calls.values()]) {
      if (call.callerSocketId === socket.id || call.calleeSocketId === socket.id) {
        endCall(call.callId, "disconnected", userId);
      }
    }
    const sockets = onlineUsers.get(userId);
    sockets?.delete(socket.id);
    if (sockets && sockets.size === 0) {
      onlineUsers.delete(userId);
      const lastSeen = new Date();
      User.findByIdAndUpdate(userId, { lastSeen }).catch(() => {});
      io.emit("user_offline", { userId, lastSeen });
    }
    console.log(`- disconnected ${userId} (online users: ${onlineUsers.size})`);
  });
});

mongoose.connect(process.env.MONGO_URI).then(() => {
  server.listen(process.env.PORT, () => console.log(`Server running on port ${process.env.PORT}`));
});