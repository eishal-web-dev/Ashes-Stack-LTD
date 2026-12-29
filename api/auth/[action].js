import { dbConnect } from "../../lib/mongodb.js";
import User from "../../models/User.js";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";
import { signToken, setAuthCookie, clearAuthCookie, getUserFromReq, canAccessPortal, isPortalOwner, portalIncidentLockdown } from "../../lib/auth.js";
import { logActivity } from "../../lib/logActivity.js";

async function doSignup(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (portalIncidentLockdown()) return res.status(503).json({ error: "Portal registration is temporarily paused for security review." });
  await dbConnect();
  const { name, email, password } = req.body || {};
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string" || !name.trim() || !email.trim() || !password) {
    return res.status(400).json({ error: "Name, email and password are required." });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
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
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0 });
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
  if (!user) return res.status(401).json({ error: "Invalid email or password." });
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(401).json({ error: "Invalid email or password." });

  if (!canAccessPortal(user)) return res.status(403).json({ error: "Portal access is currently restricted." });
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0 });
  setAuthCookie(res, token);
  await logActivity(user._id, "portal_login", { role: user.role }, user._id);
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
  if (!idToken) return res.status(400).json({ error: "Missing Google credential." });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch (e) {
    return res.status(401).json({ error: "Could not verify Google account." });
  }
  if (!payload?.email || payload.email_verified !== true) return res.status(401).json({ error: "Verified Google email required." });

  const user = await User.findOne({ email: payload.email.toLowerCase().trim() });
  if (!user) {
    return res.status(404).json({
      error: "No ASHES account found for that Gmail address. Ask your admin to add you as a client or team member first.",
    });
  }

  if (!canAccessPortal(user)) return res.status(403).json({ error: "Portal access is currently restricted." });
  const token = signToken({ id: user._id.toString(), role: user.role, name: user.name, email: user.email, sessionVersion: user.sessionVersion || 0 });
  setAuthCookie(res, token);
  await logActivity(user._id, "portal_login", { role: user.role }, user._id);
  res.status(200).json({ id: user._id, role: user.role, name: user.name, email: user.email });
}

function doLogout(req, res) {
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
    if (action === "signup") return await doSignup(req, res);
    if (action === "login") return await doLogin(req, res);
    if (action === "google") return await doGoogle(req, res);
    if (action === "logout") return doLogout(req, res);
    if (action === "me") return await doMe(req, res);
    return res.status(404).json({ error: "Unknown auth action" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
