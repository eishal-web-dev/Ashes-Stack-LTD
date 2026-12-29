import mongoose from "mongoose";
const schema = new mongoose.Schema({
  _id: String, // administrator User ID; separate collection keeps secrets out of profile responses
  encryptedSecret: { type: String, required: true },
  recoveryHashes: [String],
  lastCounter: { type: Number, default: -1 },
}, { timestamps: true });
export default mongoose.models.OwnerMfa || mongoose.model("OwnerMfa", schema);
