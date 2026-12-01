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
const SEED_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@example.com').trim();
const SEED_ADMIN_PASSWORD = requireEnv('SEED_ADMIN_PASSWORD');

async function main() {
  const adminCookie = await loginAndGetCookie(
    API_GATEWAY_URL,
    SEED_ADMIN_EMAIL,
    SEED_ADMIN_PASSWORD,
  );
  const adminApi = createAuthenticatedClient(API_GATEWAY_URL, adminCookie);

  const delJson = await adminApi('/admin/semantic-cache/entries', { method: 'DELETE' });
  const stats = await adminApi('/admin/semantic-cache/stats');
  if (stats.totalEntries !== 0) {
    throw new Error(`Expected 0 cache entries after clear, got ${stats.totalEntries}`);
  }

  console.log(
    `Semantic cache cleared (invalidatedCount=${delJson.invalidatedCount}, totalEntries=${stats.totalEntries}).`,
  );
}

main().catch((err) => {
  console.error('Failed to clear semantic cache:', err);
  process.exitCode = 1;
});
