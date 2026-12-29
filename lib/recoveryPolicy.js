import { createHash, randomBytes } from "node:crypto";

export const randomSecret = () => randomBytes(32).toString("base64url");
export const validSecret = value => typeof value === "string" && /^[\w-]{43}$/.test(value);
export const digest = value => createHash("sha256").update(value).digest("base64url");
export const nonceFor = secret => "reset_" + digest(secret);

export function matchesOwnerProof(payload, secret, isOwner, now = Math.floor(Date.now()/1000)) {
  return validSecret(secret) && payload?.nonce === nonceFor(secret) &&
    payload.email_verified === true && isOwner(payload.email) &&
    Number.isInteger(payload.iat) && payload.iat <= now + 30 && payload.iat >= now - 300;
}

export function validPassword(value) {
  return typeof value === "string" && value.trim().length >= 12 && Buffer.byteLength(value) <= 72;
}

export function ownerFilter(grant) {
  return { _id: grant.userId, email: grant.email, role: "admin", disabledAt: null,
    sessionVersion: grant.version === 0 ? { $in: [0, null] } : grant.version };
}
