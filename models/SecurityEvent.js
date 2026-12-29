import mongoose from "mongoose";
const schema = new mongoose.Schema({
  event: { type: String, required: true, index: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  path: String, method: String, ip: String, requestId: String,
  userAgent: String, targetId: String, result: String,
}, { timestamps: true });
schema.index({ createdAt: -1 });
export default mongoose.models.SecurityEvent || mongoose.model("SecurityEvent", schema);
