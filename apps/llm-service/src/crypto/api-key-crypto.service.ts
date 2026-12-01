import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type { LlmEnv } from '../config/llm.env';

const AES_ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64_KEY_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Parses a 256-bit (32-byte) encryption key encoded as 64-char hex or base64.
 * Never includes the raw key string in thrown error messages.
 */
export function parseEncryptionKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (trimmed.length === 0) {
    throw new Error('ENCRYPTION_KEY must not be empty');
  }

  if (HEX_KEY_REGEX.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  if (BASE64_KEY_REGEX.test(trimmed)) {
    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length === KEY_BYTES) {
      return decoded;
    }
  }

  throw new Error(
    'ENCRYPTION_KEY must be a valid 256-bit key encoded as 64 hex characters or 32-byte base64',
  );
}

/**
 * Encrypts a plaintext API key using AES-256-GCM with a random 12-byte IV.
 * Output format: `<base64(iv)>.<base64(authTag)>.<base64(ciphertext)>`.
 */
export function encryptApiKey(plaintext: string, key: Buffer): string {
  if (key.length !== KEY_BYTES) {
    throw new Error('Encryption key must be 32 bytes');
  }
  if (plaintext.length === 0) {
    throw new Error('API key plaintext must not be empty');
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted API key payload.
 * Never includes ciphertext or key material in thrown error messages.
 */
export function decryptApiKey(payload: string, key: Buffer): string {
  if (key.length !== KEY_BYTES) {
    throw new Error('Encryption key must be 32 bytes');
  }

  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted API key payload format');
  }

  const [ivB64, authTagB64, ciphertextB64] = parts;
  if (!ivB64 || !authTagB64 || !ciphertextB64) {
    throw new Error('Invalid encrypted API key payload format');
  }

  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
    throw new Error('Invalid encrypted API key payload metadata');
  }

  try {
    const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('Failed to decrypt API key with configured ENCRYPTION_KEY');
  }
}

@Injectable()
export class ApiKeyCryptoService {
  constructor(private readonly config: ConfigService<LlmEnv, true>) {}

  /**
   * Encrypts a plaintext API key using the configured `ENCRYPTION_KEY`.
   */
  encrypt(plaintext: string): string {
    const key = this.resolveKey();
    return encryptApiKey(plaintext, key);
  }

  /**
   * Decrypts a stored AES-256-GCM API key payload using the configured `ENCRYPTION_KEY`.
   */
  decrypt(encryptedPayload: string): string {
    const key = this.resolveKey();
    return decryptApiKey(encryptedPayload, key);
  }

  private resolveKey(): Buffer {
    const rawKey = this.config.get('ENCRYPTION_KEY') ?? '';
    if (rawKey.trim().length === 0) {
      throw new InternalServerErrorException('ENCRYPTION_KEY is not configured');
    }

    try {
      return parseEncryptionKey(rawKey);
    } catch {
      throw new InternalServerErrorException('ENCRYPTION_KEY is invalid');
    }
  }
}
