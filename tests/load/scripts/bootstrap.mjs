#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAuthenticatedClient,
  loadLocalTestEnv,
  loginAndGetCookie,
  requireEnv,
} from './auth.mjs';

loadLocalTestEnv();

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOAD_TESTS_DIR = resolve(__dirname, '..');
const REPO_ROOT = resolve(LOAD_TESTS_DIR, '..', '..');

const API_GATEWAY_URL = (process.env.LT_API_GATEWAY_URL || 'http://127.0.0.1:13000').replace(
  /\/+$/,
  '',
);
const PROMETHEUS_URL = (process.env.LT_PROMETHEUS_URL || 'http://127.0.0.1:19090').replace(
  /\/+$/,
  '',
);
const GRAFANA_URL = (process.env.LT_GRAFANA_URL || 'http://127.0.0.1:13100').replace(/\/+$/, '');
const DATABASE_URL =
  process.env.LT_DATABASE_URL ||
  'postgresql://semcache_lt:semcache_lt_pass@127.0.0.1:15432/semcache_loadtest';
const INTERNAL_SERVICE_SECRET =
  process.env.LT_INTERNAL_SERVICE_SECRET ||
  'loadtest_only_internal_secret_do_not_use_in_prod_32ch';
const CACHE_MODE = (process.env.CACHE_MODE || 'adaptive').trim().toLowerCase();
const FIXED_THRESHOLD = Number.parseFloat(process.env.FIXED_THRESHOLD || '0.9');
const WAIT_TIMEOUT_MS = Number.parseInt(process.env.LT_WAIT_TIMEOUT_MS || '180000', 10);

const SEED_CUSTOMER_EMAIL = (process.env.SEED_CUSTOMER_EMAIL || 'customer@example.com').trim();
const SEED_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@example.com').trim();
const SEED_CUSTOMER_PASSWORD = requireEnv('SEED_CUSTOMER_PASSWORD');
const SEED_ADMIN_PASSWORD = requireEnv('SEED_ADMIN_PASSWORD');

const EXPECTED_PROM_JOBS = [
  'semcache-api-gateway',
  'semcache-auth-service',
  'semcache-dialog-service',
  'semcache-semantic-cache-service',
  'semcache-llm-service',
  'semcache-knowledge-base-service',
  'semcache-embedding-service',
];

function assertIsolatedDatabase(dbUrl) {
  const parsed = new URL(dbUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (parsed.port === '5432' || (dbName === 'semcache' && !dbName.includes('loadtest'))) {
    throw new Error(
      `Refusing to run load-test bootstrap against non-isolated database "${dbUrl}". Expected isolated loadtest DB (e.g. port 15432, db semcache_loadtest).`,
    );
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(label, fn, timeoutMs = WAIT_TIMEOUT_MS, intervalMs = 2500) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const ok = await fn();
      if (ok) {
        console.log(`[ok] ${label}`);
        return;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}${lastErr ? `: ${lastErr}` : ''}`);
}

function checkTcpPort(host, port) {
  return new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(2000);
    socket.once('connect', () => {
      socket.destroy();
      resolvePromise(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolvePromise(false);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolvePromise(false);
    });
  });
}

async function fetchOk(url) {
  const res = await fetch(url);
  return res.ok;
}

function runPnpm(args, extraEnv = {}) {
  const result = spawnSync('pnpm', args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) {
    throw new Error(`Command failed: pnpm ${args.join(' ')} (exit ${result.status})`);
  }
}

async function main() {
  assertIsolatedDatabase(DATABASE_URL);
  const parsedDb = new URL(DATABASE_URL);
  const dbHost = parsedDb.hostname;
  const dbPort = Number.parseInt(parsedDb.port || '15432', 10);

  console.log('=== Phase 1: Waiting for infrastructure & microservices ===');
  await waitFor(`Postgres (${dbHost}:${dbPort})`, () => checkTcpPort(dbHost, dbPort));
  await waitFor(`Prometheus (${PROMETHEUS_URL})`, () => fetchOk(`${PROMETHEUS_URL}/-/healthy`));
  await waitFor(`Grafana (${GRAFANA_URL})`, () => fetchOk(`${GRAFANA_URL}/api/health`));
  await waitFor(`API Gateway (${API_GATEWAY_URL})`, () => fetchOk(`${API_GATEWAY_URL}/health`));

  await waitFor('All 7 Prometheus microservice targets UP', async () => {
    const res = await fetch(`${PROMETHEUS_URL}/api/v1/targets`);
    if (!res.ok) return false;
    const json = await res.json();
    const active = json?.data?.activeTargets || [];
    const upJobs = new Set(active.filter((t) => t.health === 'up').map((t) => t.labels?.job));
    return EXPECTED_PROM_JOBS.every((job) => upJobs.has(job));
  });

  console.log('\n=== Phase 2: Running Drizzle migrations & auth seed ===');
  const dbEnv = {
    DATABASE_URL,
    NODE_ENV: 'production',
    INTERNAL_SERVICE_SECRET,
    SEED_CUSTOMER_PASSWORD,
    SEED_ADMIN_PASSWORD,
  };
  for (const pkg of [
    '@semcache/auth-service',
    '@semcache/dialog-service',
    '@semcache/semantic-cache-service',
    '@semcache/knowledge-base-service',
    '@semcache/llm-service',
  ]) {
    runPnpm(['--filter', pkg, 'db:migrate'], dbEnv);
  }
  runPnpm(['--filter', '@semcache/auth-service', 'db:seed'], dbEnv);

  console.log('\n=== Phase 3: Authenticating as seeded admin & ingesting Knowledge Base ===');
  const adminCookie = await loginAndGetCookie(
    API_GATEWAY_URL,
    SEED_ADMIN_EMAIL,
    SEED_ADMIN_PASSWORD,
  );
  const adminApi = createAuthenticatedClient(API_GATEWAY_URL, adminCookie);

  // Verify customer account can also authenticate cleanly
  await loginAndGetCookie(API_GATEWAY_URL, SEED_CUSTOMER_EMAIL, SEED_CUSTOMER_PASSWORD);
  console.log(`[ok] Verified login for ${SEED_ADMIN_EMAIL} and ${SEED_CUSTOMER_EMAIL}`);

  const seedResult = await adminApi('/knowledge-base/seed/telecom', { method: 'POST' });
  console.log(
    `[ok] Telecom KB seeded via knowledge-base-service: ${seedResult.ingestedCount} ingested, ${seedResult.skippedCount} skipped (total ${seedResult.totalDocuments})`,
  );

  console.log('\n=== Phase 4: Configuring initial cache mode & clearing cache ===');
  const apiMode = CACHE_MODE === 'none' || CACHE_MODE === 'no-cache' ? 'disabled' : CACHE_MODE;
  await adminApi('/semantic-cache/settings', {
    method: 'PATCH',
    body: JSON.stringify({ mode: apiMode, fixedThreshold: FIXED_THRESHOLD }),
  });
  await adminApi('/semantic-cache/entries', { method: 'DELETE' });

  console.log('\n=== Load-Test Environment Ready ===');
  console.log(`  API Gateway : ${API_GATEWAY_URL}`);
  console.log(`  Prometheus  : ${PROMETHEUS_URL}`);
  console.log(`  Grafana     : ${GRAFANA_URL} (login: admin / admin)`);
  console.log(`  Cache Mode  : ${CACHE_MODE} (API: ${apiMode}, fixedThreshold: ${FIXED_THRESHOLD})`);
}

main().catch((err) => {
  console.error('\nBootstrap failed:', err);
  process.exitCode = 1;
});
