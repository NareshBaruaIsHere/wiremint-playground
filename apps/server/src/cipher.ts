import crypto from "node:crypto";

export const SECRET_MASK = "••••••••";
export const ENCRYPTED_PREFIX = "enc:v1:";
const MIN_KEY_LENGTH = 32;

export class MissingEncryptionKeyError extends Error {
  constructor(message = "ENV_ENCRYPTION_KEY is required to encrypt or decrypt secret variables.") {
    super(message);
    this.name = "MissingEncryptionKeyError";
  }
}

export class CiphertextTamperedError extends Error {
  constructor(message = "Secret ciphertext is malformed or failed authentication check.") {
    super(message);
    this.name = "CiphertextTamperedError";
  }
}

/**
 * Derives a 32-byte AES-256 key from a configured secret string.
 * Rejects keys shorter than 32 characters.
 */
export function deriveEncryptionKey(rawKey: string): Buffer {
  if (!rawKey || typeof rawKey !== "string" || rawKey.trim().length < MIN_KEY_LENGTH) {
    throw new Error(`ENV_ENCRYPTION_KEY must be at least ${MIN_KEY_LENGTH} characters long.`);
  }
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  return crypto.createHash("sha256").update(trimmed, "utf8").digest();
}

export function isEncryptedSecret(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ENCRYPTED_PREFIX);
}

/**
 * Encrypts a plaintext secret string using AES-256-GCM.
 * Output format: enc:v1:<iv_hex>:<auth_tag_hex>:<ciphertext_hex>
 */
export function encryptSecret(plaintext: string, key: Buffer | null | undefined): string {
  if (!key || key.length !== 32) {
    throw new MissingEncryptionKeyError();
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts an enc:v1:... secret string using AES-256-GCM.
 * Fails closed with MissingEncryptionKeyError or CiphertextTamperedError.
 */
export function decryptSecret(ciphertext: string, key: Buffer | null | undefined): string {
  if (!key || key.length !== 32) {
    throw new MissingEncryptionKeyError();
  }
  if (!isEncryptedSecret(ciphertext)) {
    throw new CiphertextTamperedError("Value is not in enc:v1 format.");
  }

  const parts = ciphertext.slice(ENCRYPTED_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new CiphertextTamperedError();
  }

  const [ivHex, tagHex, dataHex] = parts;
  if (
    !/^[0-9a-fA-F]{24}$/.test(ivHex) ||
    !/^[0-9a-fA-F]{32}$/.test(tagHex) ||
    (dataHex.length > 0 && !/^[0-9a-fA-F]+$/.test(dataHex))
  ) {
    throw new CiphertextTamperedError();
  }

  try {
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(tagHex, "hex");
    const encryptedData = Buffer.from(dataHex, "hex");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new CiphertextTamperedError();
  }
}

/**
 * Recursively redacts known secret values from strings, arrays, and objects (e.g. inspector output).
 */
export function redactSecretValues<T>(payload: T, secrets: string[]): T {
  const activeSecrets = secrets.filter((s) => typeof s === "string" && s.length >= 4);
  if (activeSecrets.length === 0 || payload === null || payload === undefined) {
    return payload;
  }

  const scrubString = (str: string): string => {
    let out = str;
    for (const sec of activeSecrets) {
      if (out.includes(sec)) {
        out = out.split(sec).join("[REDACTED]");
      }
    }
    return out;
  };

  const walk = (val: unknown): unknown => {
    if (typeof val === "string") {
      return scrubString(val);
    }
    if (Array.isArray(val)) {
      return val.map(walk);
    }
    if (typeof val === "object" && val !== null) {
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) {
        obj[k] = walk(v);
      }
      return obj;
    }
    return val;
  };

  return walk(payload) as T;
}
