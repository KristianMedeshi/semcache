import { randomBytes } from 'node:crypto';
import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type { LlmEnv } from '../config/llm.env';
import {
  ApiKeyCryptoService,
  decryptApiKey,
  encryptApiKey,
  parseEncryptionKey,
} from './api-key-crypto.service';

describe('ApiKeyCryptoService', () => {
  const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const base64Key = randomBytes(32).toString('base64');

  it('parses 64-character hex and 32-byte base64 keys', () => {
    expect(parseEncryptionKey(hexKey)).toHaveLength(32);
    expect(parseEncryptionKey(base64Key)).toHaveLength(32);
  });

  it('rejects invalid keys without leaking the raw key in error messages', () => {
    const badKey = 'super-secret-too-short';
    expect(() => parseEncryptionKey(badKey)).toThrow(/256-bit/);
    try {
      parseEncryptionKey(badKey);
    } catch (error) {
      expect((error as Error).message).not.toContain(badKey);
    }
  });

  it('encrypts and decrypts API keys with unique random IVs per call', () => {
    const key = parseEncryptionKey(hexKey);
    const plaintext = 'sk-or-v1-test-key-1234567890';

    const first = encryptApiKey(plaintext, key);
    const second = encryptApiKey(plaintext, key);

    expect(first).not.toBe(second);
    expect(first).not.toContain(plaintext);
    expect(first.split('.')).toHaveLength(3);
    expect(decryptApiKey(first, key)).toBe(plaintext);
    expect(decryptApiKey(second, key)).toBe(plaintext);
  });

  it('rejects tampered ciphertext, auth tags, or wrong keys', () => {
    const key = parseEncryptionKey(hexKey);
    const otherKey = parseEncryptionKey(base64Key);
    const encrypted = encryptApiKey('AIzaSyTestGeminiKey', key);
    const [iv, tag, cipher] = encrypted.split('.');

    const tamperedCipher = `${iv}.${tag}.${Buffer.from('tampered').toString('base64')}`;
    const tamperedTag = `${iv}.${randomBytes(16).toString('base64')}.${cipher}`;

    expect(() => decryptApiKey(tamperedCipher, key)).toThrow(/Failed to decrypt API key/);
    expect(() => decryptApiKey(tamperedTag, key)).toThrow(/Failed to decrypt API key/);
    expect(() => decryptApiKey(encrypted, otherKey)).toThrow(/Failed to decrypt API key/);
    expect(() => decryptApiKey('malformed', key)).toThrow(/Invalid encrypted API key/);
  });

  it('throws InternalServerErrorException when ENCRYPTION_KEY is missing or invalid in service', () => {
    const missingConfig = {
      get: () => '',
    } as unknown as ConfigService<LlmEnv, true>;
    const missingService = new ApiKeyCryptoService(missingConfig);
    expect(() => missingService.encrypt('secret')).toThrow(InternalServerErrorException);

    const validConfig = {
      get: () => hexKey,
    } as unknown as ConfigService<LlmEnv, true>;
    const validService = new ApiKeyCryptoService(validConfig);
    const encrypted = validService.encrypt('gemini-secret');
    expect(validService.decrypt(encrypted)).toBe('gemini-secret');
  });
});
