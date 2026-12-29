import { recover } from "../../lib/passwordRecovery.js";
import { dbConnect } from "../../lib/mongodb.js";
import User from "../../models/User.js";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";
import { signToken, setAuthCookie, clearAuthCookie, getUserFromReq, canAccessPortal, isPortalOwner, portalIncidentLockdown } from "../../lib/auth.js";
import { logActivity } from "../../lib/logActivity.js";
import { securityEvent, rateLimit, ownerAlert } from "../../lib/securityAudit.js";
import { safeRequest } from "../../lib/securityPrimitives.js";
import { verifyOwnerMfa } from "../../lib/ownerMfa.js";

async function doSignup(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (portalIncidentLockdown()) return res.status(503).json({ error: "Portal registration is temporarily paused for security review." });
  await dbConnect();
  const { name, email, password } = req.body || {};
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string" || !name.trim() || !email.trim() || !password) {
    return res.status(400).json({ error: "Name, email and password are required." });
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({ error: "Password must be at least 12 characters and at most 72 UTF-8 bytes." });
  }
  if (isPortalOwner(email)) return res.status(403).json({ error: "This account is reserved." });
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) return res.status(409).json({ error: "An account with this email already exists." });

  const hashed = await bcrypt.hash(password, 10);
  // Public signup can never grant administrator access.
  const user = await User.create({
    name,
    email: email.toLowerCase().trim(),
    password: hashed,
    role: "client",
  });

  if (!canAccessPortal(user)) return res.status(403).json({ error: "Portal access is currently restricted." });
  const mfa = user.role === "admin" ? await verifyOwnerMfa(user._id, req.body?.mfaCode) : { allowed:true, verified:false };
  if (!mfa.allowed) { await securityEvent(req, "owner_mfa_denied", user._id, "denied"); return res.status(401).json({ error: "Authenticator or recovery code required (use a fresh code)." }); }
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0, mfaVerified: mfa.verified });
  setAuthCookie(res, token);
  res.status(201).json({ id: user._id, role: user.role, name: user.name, email: user.email });
  await logActivity(user._id, "account_created", { via: "signup", role: user.role });
}

async function doLogin(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  await dbConnect();
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") return res.status(401).json({ error: "Invalid email or password." });
  const user = await User.findOne({ email: (email || "").toLowerCase().trim() });
  if (!user) { await securityEvent(req, "portal_login_failed", undefined, "denied"); return res.status(401).json({ error: "Invalid email or password." }); }
  if (Buffer.byteLength(password, "utf8") > 72) return res.status(401).json({ error: "Invalid email or password." });
  const match = await bcrypt.compare(password, user.password);
  if (!match) { await securityEvent(req, "portal_login_failed", user._id, "denied"); return res.status(401).json({ error: "Invalid email or password." }); }

  if (!canAccessPortal(user)) return res.status(403).json({ error: "Portal access is currently restricted." });
  const mfa = user.role === "admin" ? await verifyOwnerMfa(user._id, req.body?.mfaCode) : { allowed:true, verified:false };
  if (!mfa.allowed) { await securityEvent(req, "owner_mfa_denied", user._id, "denied"); return res.status(401).json({ error: "Authenticator or recovery code required (use a fresh code)." }); }
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0, mfaVerified: mfa.verified });
  setAuthCookie(res, token);
  await logActivity(user._id, "portal_login", { role: user.role }, user._id);
  await securityEvent(req, user.role === "admin" ? "owner_login" : "portal_login", user._id, "success");
  if (user.role === "admin") await ownerAlert("Administrator login", req, user._id);
  res.status(200).json({ id: user._id, role: user.role, name: user.name, email: user.email });
}

const googleClient = process.env.GOOGLE_CLIENT_ID ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID) : null;

async function doGoogle(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!googleClient) {
    return res.status(500).json({ error: "Google Sign-In isn't configured yet (GOOGLE_CLIENT_ID missing)." });
  }
  await dbConnect();
  const { idToken } = req.body || {};
  if (typeof idToken !== "string" || !idToken || idToken.length > 12000) return res.status(400).json({ error: "Invalid Google credential." });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch (e) {
    await securityEvent(req, "portal_google_login_failed", undefined, "denied");
    return res.status(401).json({ error: "Could not verify Google account." });
  }
  if (String(payload?.nonce || "").startsWith("reset_") || !payload?.email || payload.email_verified !== true) return res.status(401).json({ error: "Verified Google email required." });

  const user = await User.findOne({ email: payload.email.toLowerCase().trim() });
  if (!user) {
    return res.status(404).json({
      error: "No ASHES account found for that Gmail address. Ask your admin to add you as a client or team member first.",
    });
  }

  if (!canAccessPortal(user)) return res.status(403).json({ error: "Portal access is currently restricted." });
  const mfa = user.role === "admin" ? await verifyOwnerMfa(user._id, req.body?.mfaCode) : { allowed:true, verified:false };
  if (!mfa.allowed) { await securityEvent(req, "owner_mfa_denied", user._id, "denied"); return res.status(401).json({ error: "Authenticator or recovery code required (use a fresh code)." }); }
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0, mfaVerified: mfa.verified });
  setAuthCookie(res, token);
  await logActivity(user._id, "portal_login", { role: user.role }, user._id);
  await securityEvent(req, user.role === "admin" ? "owner_login" : "portal_login", user._id, "success");
  if (user.role === "admin") await ownerAlert("Administrator login", req, user._id);
  res.status(200).json({ id: user._id, role: user.role, name: user.name, email: user.email });
}

function doLogout(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  clearAuthCookie(res);
  res.status(200).json({ ok: true });
}

async function doMe(req, res) {
  const user = await getUserFromReq(req);
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  res.status(200).json(user);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const { action } = req.query;
  try {
    if (!safeRequest(req)) return res.status(403).json({ error: "Cross-origin request denied" });
    if (["recovery-start", "recovery-verify", "reset-password"].includes(action)) return await recover(req, res, googleClient);
    if (["signup", "login", "google"].includes(action) && req.method === "POST" && !await rateLimit(req, res, "portal-auth", 15)) return;
    if (action === "signup") return await doSignup(req, res);
    if (action === "login") return await doLogin(req, res);
    if (action === "google") return await doGoogle(req, res);
    if (action === "logout") return doLogout(req, res);
    if (action === "me") return await doMe(req, res);
    return res.status(404).json({ error: "Unknown auth action" });
  } catch (e) {
    console.error("Portal auth request failed");
    res.status(500).json({ error: "Authentication request failed" });
  }
}
