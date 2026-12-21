import Message from "../models/Message.js";
import Conversation from "../models/Conversation.js";

export const getMessages = async (req, res) => {
  const { conversationId } = req.params;
  const { cursor, limit = 20 } = req.query;

  const convo = await Conversation.findOne({ _id: conversationId, members: req.userId });
  if (!convo) return res.status(403).json({ message: "Not a member" });

  const query = { conversationId };
  if (cursor) query.createdAt = { $lt: new Date(cursor) };

  const messages = await Message.find(query).sort({ createdAt: -1 }).limit(Number(limit));
  res.json({
    messages,
    nextCursor: messages.length ? messages[messages.length - 1].createdAt : null,
  });
};
