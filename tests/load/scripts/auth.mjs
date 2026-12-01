import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOAD_TESTS_DIR = resolve(__dirname, '..');

export function loadLocalTestEnv() {
  const envPath = join(LOAD_TESTS_DIR, '.env');
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

export function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required environment variable "${name}". Copy tests/load/.env.example to tests/load/.env or export ${name}.`,
    );
  }
  return value;
}

export async function loginAndGetCookie(apiGatewayUrl, email, password) {
  const origin = new URL(apiGatewayUrl).origin;
  const res = await fetch(`${apiGatewayUrl}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origin,
    },
    body: JSON.stringify({ email, password }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Login failed for ${email} (${res.status}): ${text}`);
  }

  const rawSetCookie = res.headers.get('set-cookie');
  if (!rawSetCookie) {
    throw new Error(`Login for ${email} succeeded but no Set-Cookie header was returned`);
  }
  const cookiePair = rawSetCookie.split(';')[0]?.trim();
  if (!cookiePair) {
    throw new Error(`Unable to parse session cookie from Set-Cookie: ${rawSetCookie}`);
  }
  return cookiePair;
}

export function createAuthenticatedClient(apiGatewayUrl, cookie) {
  const origin = new URL(apiGatewayUrl).origin;
  return async function apiJson(path, init = {}) {
    const res = await fetch(`${apiGatewayUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: cookie,
        ...(init.headers || {}),
      },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`${init.method || 'GET'} ${path} -> ${res.status}: ${text}`);
    }
    return text ? JSON.parse(text) : null;
  };
}
