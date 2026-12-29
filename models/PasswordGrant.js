import mongoose from "mongoose";

// Leave the nonce tombstone beyond Google's accepted token age, including after use.
const schema = new mongoose.Schema({
  _id: String,
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  email: { type: String, required: true },
  version: { type: Number, required: true },
  digest: String,
  expires: { type: Date, required: true },
  purgeAt: { type: Date, expires: 0, required: true },
});
export default mongoose.models.PasswordGrant || mongoose.model("PasswordGrant", schema);
