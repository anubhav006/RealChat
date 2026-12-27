import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import User from "../models/User.js";
import Message from "../models/Message.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const searchUsers = async (req, res) => {
  const q = escapeRegex(String(req.query.search || ""));
  const users = await User.find({
    _id: { $ne: req.userId },
    $or: [{ name: new RegExp(q, "i") }, { email: new RegExp(q, "i") }],
  })
    .select("name email avatar")
    .limit(10);
  res.json(users);
};

// Create a DM (returns the existing one if present) or a group
export const createConversation = async (req, res) => {
  const { userIds = [], isGroup = false } = req.body;
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

  if (!Array.isArray(userIds) || !userIds.every((id) => mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "Invalid user ids" });
  }

  const members = [...new Set([req.userId, ...userIds.map(String)])];
  if (members.length < 2) return res.status(400).json({ message: "Add at least one other user" });

  if (isGroup) {
    if (!name) return res.status(400).json({ message: "Group name is required" });
    if (members.length < 3) {
      return res.status(400).json({ message: "A group needs you and at least 2 other people" });
    }
  } else if (members.length !== 2) {
    return res.status(400).json({ message: "A direct chat needs exactly one other user" });
  }

  const found = await User.countDocuments({ _id: { $in: members } });
  if (found !== members.length) return res.status(400).json({ message: "Some users do not exist" });

  if (!isGroup) {
    const existing = await Conversation.findOne({
      isGroup: false,
      members: { $all: members, $size: 2 },
    });
    if (existing) return res.json(existing);
  }

  const convo = await Conversation.create({
    isGroup,
    name: isGroup ? name : undefined,
    members,
    admin: isGroup ? req.userId : undefined,
  });

  // tell everyone else right away so the chat appears in their sidebar
  const io = req.app.get("io");
  members
    .filter((m) => m !== req.userId)
    .forEach((m) => io?.to(`user:${m}`).emit("conversation_created", { _id: convo._id }));

  res.status(201).json(convo);
};

export const getMyConversations = async (req, res) => {
  const convos = await Conversation.find({ members: req.userId })
    .populate("members", "name avatar lastSeen")
    .populate("lastMessage")
    .sort({ updatedAt: -1 })
    .lean();

  // unread = messages from others that I have not read yet
  const withUnread = await Promise.all(
    convos.map(async (c) => ({
      ...c,
      unread: await Message.countDocuments({
        conversationId: c._id,
        sender: { $ne: req.userId },
        readBy: { $ne: req.userId },
        deleted: { $ne: true },
      }),
    }))
  );
  res.json(withUnread);
};