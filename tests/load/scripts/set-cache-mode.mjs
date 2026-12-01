#!/usr/bin/env node
import {
  createAuthenticatedClient,
  loadLocalTestEnv,
  loginAndGetCookie,
  requireEnv,
} from './auth.mjs';

loadLocalTestEnv();

const API_GATEWAY_URL = (process.env.LT_API_GATEWAY_URL || 'http://127.0.0.1:13000').replace(
  /\/+$/,
  '',
);
const RAW_MODE = (process.argv[2] || process.env.CACHE_MODE || 'adaptive').trim().toLowerCase();
const FIXED_THRESHOLD = Number.parseFloat(
  process.argv[3] || process.env.FIXED_THRESHOLD || '0.9',
);
const SEED_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@example.com').trim();
const SEED_ADMIN_PASSWORD = requireEnv('SEED_ADMIN_PASSWORD');

const MODE_MAP = {
  none: 'disabled',
  'no-cache': 'disabled',
  disabled: 'disabled',
  fixed: 'fixed',
  adaptive: 'adaptive',
};

async function main() {
  const apiMode = MODE_MAP[RAW_MODE];
  if (!apiMode) {
    throw new Error(`Invalid CACHE_MODE "${RAW_MODE}". Expected: none | fixed | adaptive`);
  }
  if (!(FIXED_THRESHOLD > 0 && FIXED_THRESHOLD <= 1)) {
    throw new Error(`Invalid FIXED_THRESHOLD "${FIXED_THRESHOLD}". Expected (0, 1].`);
  }

  const adminCookie = await loginAndGetCookie(
    API_GATEWAY_URL,
    SEED_ADMIN_EMAIL,
    SEED_ADMIN_PASSWORD,
  );
  const adminApi = createAuthenticatedClient(API_GATEWAY_URL, adminCookie);

  const updated = await adminApi('/admin/semantic-cache/settings', {
    method: 'PATCH',
    body: JSON.stringify({ mode: apiMode, fixedThreshold: FIXED_THRESHOLD }),
  });
  console.log(
    `Updated semantic cache settings: mode=${updated.mode} (requested=${RAW_MODE}), fixedThreshold=${updated.fixedThreshold}`,
  );
}

main().catch((err) => {
  console.error('Failed to update cache mode:', err);
  process.exitCode = 1;
});
