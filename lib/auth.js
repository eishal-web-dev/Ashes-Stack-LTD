import jwt from "jsonwebtoken";
import cookie from "cookie";
import { dbConnect } from "./mongodb.js";
import User from "../models/User.js";
import { getJwtSigningSecret } from "./signingSecrets.js";

const ISSUER = "ashes-portal";
const AUDIENCE = "ashes-portal";
const COOKIE_NAME = "ashes_token";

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
    cookie.serialize(COOKIE_NAME, token, {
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
    cookie.serialize(COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: -1,
    })
  );
}

export function getTokenFromReq(req) {
  const cookies = cookie.parse(req.headers?.cookie || "");
  return cookies[COOKIE_NAME];
}

// The database is authoritative: role changes/deletions take effect immediately.
export async function getUserFromReq(req) {
  const token = getTokenFromReq(req);
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims || typeof claims.id !== "string" || !/^[a-f0-9]{24}$/i.test(claims.id)) return null;
  try {
    await dbConnect();
    const user = await User.findById(claims.id).select("name email role").lean();
    if (!user || !["admin", "client", "team"].includes(user.role) || claims.role !== user.role) return null;
    return { id: String(user._id), role: user.role, name: user.name, email: user.email };
  } catch (error) {
    console.error("Portal authorization lookup failed");
    return null;
  }
}
