import mongoose from "mongoose";
import Message from "../models/Message.js";
import Conversation from "../models/Conversation.js";

export const getMessages = async (req, res) => {
  const { conversationId } = req.params;
  const { cursor } = req.query;
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);

  if (!mongoose.isValidObjectId(conversationId)) {
    return res.status(400).json({ message: "Invalid conversation" });
  }

  const convo = await Conversation.findOne({ _id: conversationId, members: req.userId });
  if (!convo) return res.status(403).json({ message: "Not a member" });

  const query = { conversationId };
  if (cursor) {
    const before = new Date(cursor);
    if (Number.isNaN(before.getTime())) return res.status(400).json({ message: "Invalid cursor" });
    query.createdAt = { $lt: before };
  }

  const messages = await Message.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("replyTo", "sender text attachment deleted");

  res.json({
    messages,
    nextCursor: messages.length ? messages[messages.length - 1].createdAt : null,
  });
};