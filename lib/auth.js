import jwt from "jsonwebtoken";
import { parseCookie, stringifySetCookie } from "cookie";
import { dbConnect } from "./mongodb.js";
import User from "../models/User.js";
import { getJwtSigningSecret } from "./signingSecrets.js";
import { safeRequest } from "./securityPrimitives.js";
import { securityEvent } from "./securityAudit.js";
import { isOwnerMfaEnabled } from "./ownerMfa.js";

const ISSUER = "ashes-portal";
const AUDIENCE = "ashes-portal";
const COOKIE_NAME = "ashes_token";

export function isPortalOwner(email) {
  const owner = String(process.env.PORTAL_ADMIN_EMAIL || "").trim().toLowerCase();
  return !!owner && typeof email === "string" && email.trim().toLowerCase() === owner;
}

export function portalIncidentLockdown() {
  return String(process.env.PORTAL_INCIDENT_LOCKDOWN || "").toLowerCase() === "true";
}

export function canAccessPortal(user) {
  if (!user || user.disabledAt || !["admin", "client", "team"].includes(user.role)) return false;
  if (user.role === "admin") return isPortalOwner(user.email);
  return !portalIncidentLockdown();
}

export function signToken(payload) {
  return jwt.sign(payload, getJwtSigningSecret(), { algorithm: "HS256", issuer: ISSUER, audience: AUDIENCE, expiresIn: payload.role === "admin" ? "12h" : "30d" });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, getJwtSigningSecret(), { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE });
  } catch (e) {
    return null;
  }
}

export function setAuthCookie(res, token) {
  res.setHeader(
    "Set-Cookie",
    stringifySetCookie({ name: COOKIE_NAME, value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    })
  );
}

export function clearAuthCookie(res) {
  res.setHeader(
    "Set-Cookie",
    stringifySetCookie({ name: COOKIE_NAME, value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: -1,
    })
  );
}

export function getTokenFromReq(req) {
  const cookies = parseCookie(req.headers?.cookie || "");
  return cookies[COOKIE_NAME];
}

// The database is authoritative: role changes/deletions take effect immediately.
export async function getUserFromReq(req) {
  if (!safeRequest(req)) return null;
  const token = getTokenFromReq(req);
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims || typeof claims.id !== "string" || !/^[a-f0-9]{24}$/i.test(claims.id)) return null;
  try {
    await dbConnect();
    const user = await User.findById(claims.id).select("name email role disabledAt sessionVersion").lean();
    if (!canAccessPortal(user) || claims.role !== user.role || (claims.sessionVersion || 0) !== (user.sessionVersion || 0)) return null;
    if (user.role === "admin" && await isOwnerMfaEnabled(user._id) && claims.mfaVerified !== true) return null;
    if (user.role === "admin") await securityEvent(req, "admin_request", user._id, "authorized");
    return { id: String(user._id), role: user.role, name: user.name, email: user.email };
  } catch (error) {
    console.error("Portal authorization lookup failed");
    return null;
  }
}
