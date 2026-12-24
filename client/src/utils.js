export const otherMember = (convo, userId) =>
  convo.members.find((m) => m._id !== userId) || convo.members[0];

export const convoTitle = (convo, userId) =>
  convo.isGroup ? convo.name || "Group" : otherMember(convo, userId)?.name || "Chat";

export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

export const dayLabel = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
};

// time for today, short date otherwise (sidebar)
export const formatListTime = (iso) => {
  if (!iso) return "";
  return sameDay(iso, new Date())
    ? formatTime(iso)
    : new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
};

const AVATAR_COLORS = ["#2F7F79", "#B5651D", "#5B6CC4", "#A24B6F", "#5A7A1E", "#7A5C99"];
export const colorFor = (name = "") => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export const lastSeenLabel = (iso) => {
  if (!iso) return "Offline";
  const d = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(d, new Date())) return `last seen today at ${formatTime(iso)}`;
  if (sameDay(d, yesterday)) return `last seen yesterday at ${formatTime(iso)}`;
  return `last seen ${d.toLocaleDateString([], { day: "numeric", month: "short" })}`;
};