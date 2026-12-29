import jwt from "jsonwebtoken";
import { parseCookie, stringifySetCookie } from "cookie";

import { getWorkOSSigningSecret } from "./signingSecrets.js";
const COOKIE_NAME = "ashes_brain_token";
const ISSUER = "ashes-work-os";
const ROBOLAB_AUDIENCE = "ashes-robolab";

export function signWorkOSSession(payload) {
  return jwt.sign({ ...payload, typ: "workos_user" }, getWorkOSSigningSecret(), { algorithm: "HS256", issuer: ISSUER, expiresIn: "30d" });
}

export function verifyWorkOSSession(token) {
  try {
    const payload = jwt.verify(String(token || ""), getWorkOSSigningSecret(), { algorithms: ["HS256"], issuer: ISSUER });
    return payload?.typ === "workos_user" ? payload : null;
  } catch {
    return null;
  }
}

export function signRoboLabSession(payload) {
  return jwt.sign({ ...payload, typ: "robolab_user" }, getWorkOSSigningSecret(), {
    algorithm: "HS256", issuer: ISSUER,
    audience: ROBOLAB_AUDIENCE,
    expiresIn: "7d",
  });
}

export function verifyRoboLabSession(token) {
  try {
    const payload = jwt.verify(String(token || ""), getWorkOSSigningSecret(), {
      algorithms: ["HS256"], issuer: ISSUER,
      audience: ROBOLAB_AUDIENCE,
    });
    return payload?.typ === "robolab_user" ? payload : null;
  } catch {
    return null;
  }
}

export function setWorkOSCookie(res, token) {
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

export function clearWorkOSCookie(res) {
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

export function getWorkOSUserFromReq(req) {
  const cookies = parseCookie(req.headers.cookie || "");
  return verifyWorkOSSession(cookies[COOKIE_NAME]);
}
