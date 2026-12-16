import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

function getDerivedKey(purpose: string): Buffer {
  const secret = (process.env.COOKIE_SECRET ?? "").trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "COOKIE_SECRET must be set and at least 16 characters to seal Secret Santa pairings.",
    );
  }
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

/** Encrypts a sibling's assigned recipient ID bound to their slot ID as AAD. */
export function sealAssignment(giverSlotId: string, recipientSlotId: string): string {
  const key = getDerivedKey("secret-santa-seal-v1");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(giverSlotId, "utf8"));
  const ciphertext = Buffer.concat([
    cipher.update(recipientSlotId, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${ciphertext.toString("hex")}`;
}

/** Decrypts a sealed match string for the given giver slot ID. */
export function unsealAssignment(giverSlotId: string, sealed: string): string | null {
  const parts = sealed.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  const [, ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) return null;

  try {
    const key = getDerivedKey("secret-santa-seal-v1");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAAD(Buffer.from(giverSlotId, "utf8"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    return null;
  }
}

/** Salted scrypt hash for a sibling's 4-digit personal PIN. */
export function hashPin(slotId: string, pin: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(`${slotId}:${pin}`, salt, 32);
  return `v1:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPin(slotId: string, pin: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(`${slotId}:${pin}`, salt, 32);
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
