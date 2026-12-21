export const otherMember = (convo, userId) =>
  convo.members.find((m) => m._id !== userId) || convo.members[0];

export const convoTitle = (convo, userId) =>
  convo.isGroup ? convo.name || "Group" : otherMember(convo, userId)?.name || "Chat";

export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
