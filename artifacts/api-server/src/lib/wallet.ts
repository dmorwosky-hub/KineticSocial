import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ALGORITHM = "aes-256-gcm";
const KEY_ENV = "SESSION_SECRET";

function getDerivedKey(): Buffer {
  const secret = process.env[KEY_ENV];
  if (!secret) throw new Error(`${KEY_ENV} env var is required for wallet encryption`);
  // Derive a 32-byte key by hashing the secret
  const { createHash } = require("crypto");
  return createHash("sha256").update(secret).digest();
}

export function encryptPrivateKey(privateKey: string): string {
  const key = getDerivedKey();
  const iv = randomBytes(16);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKey, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Format: iv:authTag:ciphertext — all hex
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptPrivateKey(stored: string): `0x${string}` {
  const key = getDerivedKey();
  const [ivHex, authTagHex, encryptedHex] = stored.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString("utf8") as `0x${string}`;
}

export interface GeneratedWallet {
  address: `0x${string}`;
  encryptedPrivateKey: string;
}

export function generateAgentWallet(): GeneratedWallet {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  return {
    address: account.address,
    encryptedPrivateKey: encryptPrivateKey(privateKey),
  };
}

export function getAccountFromAgent(encryptedPrivateKey: string) {
  const privateKey = decryptPrivateKey(encryptedPrivateKey);
  return privateKeyToAccount(privateKey);
}
