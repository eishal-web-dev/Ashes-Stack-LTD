import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
// RFC 6238 (SHA-1, 30-second time step, 6 digits).
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(bytes) {
  let bits = 0, acc = 0, output = "";
  for (const byte of bytes) {
    acc = (acc << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; output += ALPHABET[(acc >>> bits) & 31]; }
  }
  if (bits) output += ALPHABET[(acc << (5-bits)) & 31];
  return output;
}
export function base32Decode(str) {
  let bits = 0, acc = 0; const out = [];
  for (const ch of str) {
    const n = ALPHABET.indexOf(ch);
    if (n < 0) throw new Error("Invalid Base32");
    acc = (acc << 5) | n; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((acc >>> bits) & 255); }
  }
  return Buffer.from(out);
}
export function generateSecret() { return base32Encode(randomBytes(20)); }
export function hotp(secret, counter, digits = 6) {
  const byteCounter = Buffer.alloc(8); byteCounter.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(byteCounter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % (10 ** digits)).padStart(digits, "0");
}
export function matchTotp(secret, code, now = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30000);
  for (const offset of [0, -1, 1]) {
    if (current + offset < 0) continue;
    if (timingSafeEqual(Buffer.from(hotp(secret, current + offset)), Buffer.from(code))) return current + offset;
  }
  return null;
}
