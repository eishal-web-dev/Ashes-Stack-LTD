import { randomBytes, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import OwnerMfa from "../models/OwnerMfa.js";
import User from "../models/User.js";
import { generateSecret, matchTotp } from "./totp.js";
import { rateLimit, securityEvent, ownerAlert } from "./securityAudit.js";

function key() {
  const raw = process.env.PORTAL_MFA_ENCRYPTION_KEY || "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error("MFA encryption not configured");
  return Buffer.from(raw, "hex");
}
function seal(value, aad) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(aad));
  return [iv, Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]), cipher.getAuthTag()].map(x=>x.toString("base64url")).join(".");
}
function open(value, aad) {
  if (typeof value !== "string" || value.length > 1000) throw new Error("Invalid encrypted payload");
  const [iv, data, tag, extra] = value.split(".");
  if (!iv || !data || !tag || extra) throw new Error("Invalid encrypted payload");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8"));
}
function recoveryHash(code) {
  return createHash("sha256").update(String(code).toUpperCase().replace(/-/g, "")).digest("hex");
}
export async function isOwnerMfaEnabled(userId) { return !!await OwnerMfa.exists({_id: String(userId)}); }
export async function verifyOwnerMfa(userId, submitted) {
  const record = await OwnerMfa.findById(String(userId)).lean();
  if (!record) return { allowed: true, verified: false };
  const code = typeof submitted === "string" ? submitted.trim() : "";
  if (/^\d{6}$/.test(code)) {
    const secret = open(record.encryptedSecret, "owner-mfa:" + userId).secret;
    const counter = matchTotp(secret, code);
    if (counter === null) return { allowed: false };
    const used = await OwnerMfa.updateOne({ _id: String(userId), lastCounter: { $lt: counter } }, { $set: { lastCounter: counter } });
    return { allowed: used.modifiedCount === 1, verified: used.modifiedCount === 1 };
  }
  if (/^[A-F0-9-]{20,24}$/i.test(code)) {
    const hash = recoveryHash(code);
    const used = await OwnerMfa.updateOne({ _id: String(userId), recoveryHashes: hash }, { $pull: { recoveryHashes: hash } });
    return { allowed: used.modifiedCount === 1, verified: used.modifiedCount === 1 };
  }
  return { allowed: false };
}
export async function ownerMfaHandler(req, res, authUser) {
  const userId = String(authUser.id);
  const enabled = await isOwnerMfaEnabled(userId);
  if (req.method === "GET") return res.status(200).json({ enabled, configured: /^[a-f0-9]{64}$/i.test(process.env.PORTAL_MFA_ENCRYPTION_KEY || "") });
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed"});
  if (enabled) return res.status(409).json({error:"Authenticator already enabled. Recovery requires verified support; do not share your codes."});
  if (!await rateLimit(req, res, "owner-mfa-enroll", 10)) return;
  const { action, password, ticket, code } = req.body || {};
  const user = await User.findById(userId).select("password").lean();
  if (!user || typeof password !== "string" || !await bcrypt.compare(password, user.password)) {
    await securityEvent(req, "mfa_enrollment_denied", userId, "denied");
    return res.status(401).json({error:"Current portal password is required."});
  }
  if (action === "begin") {
    const secret = generateSecret(), expiresAt = Date.now() + 600000;
    const pending = seal({secret, expiresAt}, "owner-mfa-enroll:" + userId);
    return res.status(200).json({secret, ticket:pending, expiresAt});
  }
  if (action !== "confirm") return res.status(400).json({error:"Unknown MFA action"});
  let pending;
  try { pending = open(ticket, "owner-mfa-enroll:" + userId); } catch { return res.status(400).json({error:"Invalid enrollment. Start again."}); }
  if (pending.expiresAt < Date.now()) return res.status(400).json({error:"Enrollment expired. Start again."});
  const counter = matchTotp(pending.secret, code);
  if (counter === null) return res.status(400).json({error:"Incorrect authenticator code."});
  const recoveryCodes = Array.from({length:8},()=>randomBytes(10).toString("hex").toUpperCase().match(/.{1,5}/g).join("-"));
  try {
    await OwnerMfa.create({_id:userId, encryptedSecret:seal({secret:pending.secret}, "owner-mfa:"+userId), recoveryHashes:recoveryCodes.map(recoveryHash), lastCounter:counter});
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({error:"Authenticator already enabled."});
    throw e;
  }
  await User.updateOne({_id:userId}, {$inc:{sessionVersion:1}});
  await securityEvent(req, "owner_mfa_enabled", userId, "success");
  await ownerAlert("Administrator authenticator enabled", req, userId);
  return res.status(200).json({enabled:true, recoveryCodes});
}
