import Conversation from "../models/Conversation.js";
import User from "../models/User.js";
import Message from "../models/Message.js";

export const searchUsers = async (req, res) => {
  const q = req.query.search || "";
  const users = await User.find({
    _id: { $ne: req.userId },
    $or: [{ name: new RegExp(q, "i") }, { email: new RegExp(q, "i") }],
  })
    .select("name email avatar")
    .limit(10);
  res.json(users);
};

// Create a DM (returns existing one if present) or a group
export const createConversation = async (req, res) => {
  const { userIds = [], isGroup = false, name } = req.body;
  const members = [...new Set([req.userId, ...userIds])];
  if (members.length < 2) return res.status(400).json({ message: "Add at least one other user" });

  if (!isGroup) {
    if (members.length !== 2) return res.status(400).json({ message: "DM needs exactly one other user" });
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
      }),
    }))
  );
  res.json(withUnread);
};