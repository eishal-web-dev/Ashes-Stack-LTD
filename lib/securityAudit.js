import SecurityEvent from "../models/SecurityEvent.js";
import SecurityRate from "../models/SecurityRate.js";
import User from "../models/User.js";
import { dbConnect } from "./mongodb.js";
import { clientIp, rateKey, requestMeta } from "./securityPrimitives.js";
import { sendMail, isMailConfigured } from "./mailer.js";
import { notify } from "./notify.js";

export async function securityEvent(req, event, actor = undefined, result = "observed") {
  const row = { event, actor, result, ...requestMeta(req) };
  // Runtime log is a second evidence channel. Never log passwords, credentials, cookies or payloads.
  console.info("PORTAL_SECURITY", JSON.stringify(row));
  try {
    await dbConnect();
    await SecurityEvent.create(row);
    return true;
  } catch { console.error("PORTAL_SECURITY audit persistence failed"); return false; }
}

// Atomic, shared across serverless instances. Rate counters expire automatically.
export async function rateLimit(req, res, scope, limit = 15) {
  try {
    await dbConnect();
    const windowMs = 600000, now = Date.now(), key = rateKey(scope, clientIp(req), now, windowMs);
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((Math.floor(now/windowMs)+2)*windowMs) } };
    let row;
    try {
      row = await SecurityRate.findOneAndUpdate({ _id: key }, update, { upsert: true, new: true, setDefaultsOnInsert: false });
    } catch (e) {
      if (e?.code !== 11000) throw e;
      row = await SecurityRate.findOneAndUpdate({ _id: key }, { $inc: { count: 1 } }, { new: true });
    }
    if (!row || row.count > limit) {
      if (row?.count === limit + 1) { await securityEvent(req, "login_rate_limited", undefined, "blocked"); await ownerAlert("Repeated authentication attempts rate-limited", req); }
      res.setHeader("Retry-After", String(Math.ceil((windowMs - now % windowMs)/1000)));
      res.status(429).json({ error: "Too many attempts. Please wait and try again." });
      return false;
    }
    return true;
  } catch {
    console.error("PORTAL_SECURITY rate limiter unavailable");
    res.status(503).json({ error: "Security checks temporarily unavailable. Please retry." });
    return false;
  }
}

export async function ownerAlert(event, req, ownerId) {
  const when = new Date().toISOString();
  const ip = clientIp(req) || "unavailable";
  const message = event + " at " + when + " (UTC). Source IP: " + ip + ". Review your security activity.";
  try {
    const owner = ownerId ? { _id: ownerId } : await User.findOne({ email: String(process.env.PORTAL_ADMIN_EMAIL || "").trim().toLowerCase(), role: "admin" }).select("_id").lean();
    if (owner?._id) await notify(owner._id, { type: "security_alert", title: "Portal security alert", message, link: "/admin/account" });
  } catch { console.error("PORTAL_SECURITY in-app alert failed"); }
  if (isMailConfigured() && process.env.PORTAL_ADMIN_EMAIL) {
    const result = await sendMail({ to: process.env.PORTAL_ADMIN_EMAIL, subject: "Ashes Stack security alert", html: "<p>" + message + "</p>" });
    if (!result.sent) console.warn("PORTAL_SECURITY email alert failed");
  }
}
