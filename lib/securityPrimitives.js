import { createHash } from "node:crypto";
import { isIP } from "node:net";

// Vercel overwrites the edge IP header; don't trust arbitrary X-Forwarded-For values.
export function clientIp(req) {
  if (!process.env.VERCEL) return null;
  const raw = req.headers?.["x-vercel-forwarded-for"];
  const value = typeof raw === "string" ? raw.trim() : "";
  return isIP(value) ? value : null;
}
export function cleanHeader(value, max = 300) {
  return typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]/g, "").slice(0, max) : "";
}
export function safeRequest(req) {
  const method = String(req.method || "").toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return false;
  if (["cross-site", "same-site"].includes(req.headers?.["sec-fetch-site"])) return false;
  const origin = req.headers?.origin;
  if (!origin) return true; // non-browser clients; still require authenticated session
  try {
    const url = new URL(origin);
    return url.host === req.headers?.host && (url.protocol === "https:" || (process.env.NODE_ENV !== "production" && url.protocol === "http:"));
  } catch { return false; }
}
export function safeId(value) {
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value) ? value : undefined;
}
export function rateKey(scope, ip, now = Date.now(), windowMs = 10 * 60_000) {
  return createHash("sha256").update(scope + "|" + (ip || "unknown") + "|" + Math.floor(now / windowMs)).digest("hex");
}
export function requestMeta(req) {
  const path = String(req.url || "").split("?")[0].slice(0, 240);
  return {
    path: cleanHeader(path, 240),
    method: cleanHeader(req.method, 12),
    ip: clientIp(req),
    requestId: cleanHeader(req.headers?.["x-vercel-id"], 160),
    userAgent: cleanHeader(req.headers?.["user-agent"], 300),
    targetId: safeId(req.body?.clientId) || safeId(req.body?.userId) || safeId(req.body?.id) || safeId(req.query?.id) || safeId(req.query?.clientId),
  };
}
