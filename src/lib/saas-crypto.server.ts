import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function getSaasSecretKey(): Buffer {
  const hexKey = process.env["BEACON_ENCRYPTION_KEY"] || process.env["WORKSPACE_ENCRYPTION_KEY"];
  if (hexKey && /^[a-fA-F0-9]{64}$/.test(hexKey.trim())) {
    return Buffer.from(hexKey.trim(), "hex");
  }
  const seed =
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_URL"] ||
    "askivo-saas-dev-key-material-configure-BEACON_ENCRYPTION_KEY";
  return createHash("sha256").update(seed).digest();
}

export function encryptSecretValue(plain: string): string {
  const key = getSaasSecretKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecretValue(ciphertext: string): string {
  if (!ciphertext || !ciphertext.startsWith("v1:")) {
    throw new Error("Invalid encrypted credential format.");
  }
  const [, ivHex, tagHex, dataHex] = ciphertext.split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Malformed encrypted credential.");
  }
  const key = getSaasSecretKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function maskSecretValue(secret: string): string {
  const s = secret.trim();
  if (!s) return "";
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value.trim()).digest("hex");
}
