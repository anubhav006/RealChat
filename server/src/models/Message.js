import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: String,
    // NOTE: do not name a field "type" inside a nested object, Mongoose treats it as the schema type
    attachment: { url: String, kind: String, width: Number, height: Number },
    replyTo: { type: mongoose.Schema.Types.ObjectId, ref: "Message" },
    deleted: { type: Boolean, default: false },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

messageSchema.index({ conversationId: 1, createdAt: -1 });

export default mongoose.model("Message", messageSchema);