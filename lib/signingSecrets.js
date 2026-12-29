// Server-only signing keys. Never substitute a built-in or predictable key.
export function getJwtSigningSecret() {
  const secret = process.env.JWT_SECRET;
  if (typeof secret !== "string" || secret.trim().length < 32) {
    throw new Error("JWT_SECRET must be configured with a strong random value");
  }
  return secret;
}

export function getWorkOSSigningSecret() {
  const secret = process.env.WORKOS_JWT_SECRET;
  if (secret !== undefined) {
    if (typeof secret !== "string" || secret.trim().length < 32) {
      throw new Error("WORKOS_JWT_SECRET must be a strong random value");
    }
    return secret;
  }
  return getJwtSigningSecret() + ":ashes-work-os";
}
