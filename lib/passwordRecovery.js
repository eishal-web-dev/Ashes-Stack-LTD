import bcrypt from "bcryptjs";
import { parseCookie, stringifySetCookie } from "cookie";
import User from "../models/User.js";
import PasswordGrant from "../models/PasswordGrant.js";
import { isPortalOwner, canAccessPortal, clearAuthCookie } from "./auth.js";
import { verifyOwnerMfa } from "./ownerMfa.js";
import { securityEvent, ownerAlert, rateLimit } from "./securityAudit.js";
import { randomSecret, validSecret, digest, nonceFor, matchesOwnerProof, validPassword, ownerFilter } from "./recoveryPolicy.js";

const cookie = "__Host-ashes-recovery";

export async function recover(req, res, google) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST required." });
  const { action } = req.query;
  if (!await rateLimit(req, res, action, action === "recovery-start" ? 15 : 6)) return;
  const deny = async () => {
    await securityEvent(req, "owner_recovery_failed", undefined, "denied");
    return res.status(400).json({ error: "Verification failed or expired. Restart with your owner Google account and a fresh code if enabled." });
  };
  if (!google) return res.status(503).json({error:"Recovery unavailable."});
  if (action === "recovery-start") {
    const secret = randomSecret();
    res.setHeader("Set-Cookie", stringifySetCookie({ name: cookie, value: secret,
      httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 900 }));
    return res.json({ nonce: nonceFor(secret) });
  }
  const secret = parseCookie(req.headers.cookie || "")[cookie];
  if (!validSecret(secret)) return deny();
  const nonce = nonceFor(secret);
  const { idToken, mfaCode, grant, password } = req.body || {};
  if (action === "recovery-verify") {
    if (typeof idToken !== "string" || !idToken || idToken.length > 12000) return deny();
    let payload;
    try {
      const ticket = await google.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    } catch { return deny(); }
    if (!matchesOwnerProof(payload, secret, isPortalOwner)) return deny();
    const user = await User.findOne({ email: payload.email.trim().toLowerCase(), role: "admin" });
    if (!canAccessPortal(user)) return deny();
    const mfa = await verifyOwnerMfa(user._id, mfaCode);
    if (!mfa.allowed) return deny();
    const token = randomSecret();
    try {
      await PasswordGrant.create({ _id: nonce, userId: user._id, email: user.email,
        version: user.sessionVersion || 0, digest: digest(token),
        expires: new Date(Date.now()+300000), purgeAt: new Date(Date.now()+3600000) });
    } catch (error) {
      if (error.code === 11000) return deny();
      throw error;
    }
    await securityEvent(req, "owner_recovery_verified", user._id, "success");
    return res.json({ grant: token });
  }
  if (action !== "reset-password" || !validSecret(grant)) return deny();
  if (!validPassword(password)) return res.status(400).json({error:"Use at least 12 characters and at most 72 UTF-8 bytes."});
  const proof = await PasswordGrant.findOneAndUpdate(
    { _id: nonce, digest: digest(grant), expires: { $gt: new Date() } },
    { $unset: { digest: 1 } }, { returnDocument: "before" });
  if (!proof || !isPortalOwner(proof.email)) return deny();
  const hashed = await bcrypt.hash(password, 12);
  const result = await User.updateOne(ownerFilter(proof),
    { $set: { password: hashed }, $inc: { sessionVersion: 1 } });
  if (result.modifiedCount !== 1) return deny();
  clearAuthCookie(res);
  await securityEvent(req, "owner_password_reset", proof.userId, "success");
  await ownerAlert("Administrator password reset", req, proof.userId);
  return res.json({ ok: true });
}
