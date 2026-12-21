import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    avatar: String,
    lastSeen: Date,
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
