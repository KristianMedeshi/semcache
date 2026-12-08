import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Rate, Trend } from 'k6/metrics';

export const CACHE_MODE = (__ENV.CACHE_MODE || 'adaptive').trim().toLowerCase();
export const API_CACHE_MODE =
  CACHE_MODE === 'none' || CACHE_MODE === 'no-cache' ? 'disabled' : CACHE_MODE;

if (!['none', 'no-cache', 'disabled', 'fixed', 'adaptive'].includes(CACHE_MODE)) {
  throw new Error(`Invalid CACHE_MODE "${CACHE_MODE}". Expected: none | fixed | adaptive`);
}

export const API_BASE_URL = (__ENV.API_BASE_URL || 'http://127.0.0.1:13000').replace(/\/+$/, '');
const API_ORIGIN_MATCH = /^(https?:\/\/[^/]+)/.exec(API_BASE_URL);
const API_ORIGIN = API_ORIGIN_MATCH ? API_ORIGIN_MATCH[1] : API_BASE_URL;

const SPECIAL_DATASET_SIZES = new Set([20, 100, 500, 2000]);
const RAW_TOTAL_REQUESTS = (__ENV.TOTAL_REQUESTS || '').trim();
const REQUESTED_TOTAL = RAW_TOTAL_REQUESTS ? Number.parseInt(RAW_TOTAL_REQUESTS, 10) : 2000;
if (!SPECIAL_DATASET_SIZES.has(REQUESTED_TOTAL)) {
  throw new Error(
    `Invalid TOTAL_REQUESTS "${RAW_TOTAL_REQUESTS}". Allowed values: 20, 100, 500, 2000`,
  );
}
const DEFAULT_DATASET_PATH = `../../../data/dataset_${REQUESTED_TOTAL}.jsonl`;

export const FIXED_THRESHOLD = Number.parseFloat(__ENV.FIXED_THRESHOLD || '0.90');
export const DATASET_PATH = __ENV.DATASET_PATH || DEFAULT_DATASET_PATH;
export const MODEL = (__ENV.MODEL || '').trim();
export const REQUEST_TIMEOUT = __ENV.REQUEST_TIMEOUT || '90s';
export const MAX_LLM_RPM = Math.max(0, Number.parseInt(__ENV.MAX_LLM_RPM || '0', 10));
export const CLEAR_CACHE_ON_START =
  (__ENV.CLEAR_CACHE_ON_START || 'true').trim().toLowerCase() === 'true';

const SEED_ADMIN_EMAIL = (__ENV.SEED_ADMIN_EMAIL || 'admin@example.com').trim();
const SEED_ADMIN_PASSWORD = (__ENV.SEED_ADMIN_PASSWORD || '').trim();
const SEED_CUSTOMER_EMAIL = (__ENV.SEED_CUSTOMER_EMAIL || 'customer@example.com').trim();
const SEED_CUSTOMER_PASSWORD = (__ENV.SEED_CUSTOMER_PASSWORD || '').trim();

if (!SEED_ADMIN_PASSWORD || !SEED_CUSTOMER_PASSWORD) {
  throw new Error(
    'SEED_ADMIN_PASSWORD and SEED_CUSTOMER_PASSWORD env vars are required (load tests/load/.env before running k6).',
  );
}

const BASELINE_TOKENS_PER_REQ = Number.parseInt(__ENV.BASELINE_TOKENS_PER_REQ || '480', 10);
const COST_PER_1M_PROMPT = Number.parseFloat(__ENV.COST_PER_1M_PROMPT_TOKENS || '0.15');
const COST_PER_1M_COMPLETION = Number.parseFloat(__ENV.COST_PER_1M_COMPLETION_TOKENS || '0.60');
const PROMPT_TOKEN_SHARE = 0.65;

// Custom k6 metrics streamed to Prometheus Remote Write and exported in summaries
export const queryLatencyMs = new Trend('query_latency_ms', true);
export const cacheHitRate = new Rate('cache_hit_rate');
export const cacheFalseHitRate = new Rate('cache_false_hit_rate');
export const hardNegativeFalseHitRate = new Rate('hard_negative_false_hit_rate');
export const paraphraseHitRate = new Rate('paraphrase_hit_rate');
export const cacheSourceLinkageRate = new Rate('cache_source_linkage_rate');
export const responseAccuracy = new Rate('response_accuracy');
export const tokensSaved = new Counter('tokens_saved');
export const tokensConsumed = new Counter('tokens_consumed');
export const estimatedCostUsd = new Counter('estimated_cost_usd');
export const estimatedCostSavedUsd = new Counter('estimated_cost_saved_usd');

export const dataset = new SharedArray('semcache_dataset_2000', () =>
  open(DATASET_PATH)
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line)),
);

const queryToRecord = new Map();
for (const item of dataset) {
  queryToRecord.set(item.query.trim(), item);
}

let vuDialogId = null;

function computeCostUsd(promptTokens, completionTokens) {
  return (
    (promptTokens / 1_000_000) * COST_PER_1M_PROMPT +
    (completionTokens / 1_000_000) * COST_PER_1M_COMPLETION
  );
}

function extractSetCookieHeader(res) {
  for (const [key, val] of Object.entries(res.headers || {})) {
    if (key.toLowerCase() === 'set-cookie') {
      const first = Array.isArray(val) ? val[0] : val;
      if (first) {
        return String(first).split(';')[0].trim();
      }
    }
  }
  return '';
}

function loginUser(email, password) {
  const res = http.post(`${API_BASE_URL}/auth/login`, JSON.stringify({ email, password }), {
    headers: {
      'Content-Type': 'application/json',
      Origin: API_ORIGIN,
    },
    jar: new http.CookieJar(),
    timeout: '15s',
  });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status} ${res.body}`);
  }
  const cookiePair = extractSetCookieHeader(res);
  if (!cookiePair) {
    throw new Error(`Login for ${email} did not return a Set-Cookie header`);
  }
  return cookiePair;
}

function authHeaders(cookie) {
  return {
    'Content-Type': 'application/json',
    Origin: API_ORIGIN,
    Cookie: cookie,
  };
}

function resolveLlmMetadata(adminCookie) {
  const envProvider = (__ENV.LLM_PROVIDER || __ENV.FALLBACK_LLM_PROVIDER || '').trim();
  const envModel = (__ENV.FALLBACK_LLM_MODEL || '').trim();
  const envBaseUrl = (__ENV.FALLBACK_LLM_BASE_URL || '').trim();

  let settings = null;
  let providers = [];

  const settingsRes = http.get(`${API_BASE_URL}/llm/settings`, {
    headers: authHeaders(adminCookie),
    jar: new http.CookieJar(),
    timeout: '15s',
  });
  if (settingsRes.status === 200) {
    settings = settingsRes.json();
  }

  const providersRes = http.get(`${API_BASE_URL}/llm/providers`, {
    headers: authHeaders(adminCookie),
    jar: new http.CookieJar(),
    timeout: '15s',
  });
  if (providersRes.status === 200) {
    const parsed = providersRes.json();
    if (Array.isArray(parsed)) {
      providers = parsed;
    }
  }

  const findProvider = (providerId) =>
    providerId ? providers.find((p) => p && p.id === providerId) || null : null;
  const findModel = (provider, modelRecordId) => {
    if (!provider || !Array.isArray(provider.models) || !modelRecordId) return null;
    return provider.models.find((m) => m && m.id === modelRecordId) || null;
  };

  const activeProvider = findProvider(settings?.activeProviderId);
  const activeModel = findModel(activeProvider, settings?.activeModelId);
  const fallbackProvider = findProvider(settings?.fallbackProviderId);
  const fallbackModel = findModel(fallbackProvider, settings?.fallbackModelId);

  const isFromRouting = Boolean(activeProvider);

  return {
    provider: activeProvider?.type || envProvider || 'lmstudio',
    providerName: activeProvider?.name || (envProvider ? 'env-fallback' : 'mock-llm'),
    model: MODEL || activeModel?.modelId || envModel || 'support-llm',
    modelOverride: MODEL || null,
    baseUrl: activeProvider?.baseUrl || envBaseUrl || null,
    fallbackProvider: fallbackProvider?.type || null,
    fallbackModel: fallbackModel?.modelId || null,
    source: isFromRouting ? 'routing-settings' : 'env-fallback',
  };
}

export function setupEnvironment() {
  const healthRes = http.get(`${API_BASE_URL}/health`, { timeout: '15s' });
  if (healthRes.status !== 200) {
    throw new Error(`API Gateway /health check failed: ${healthRes.status} ${healthRes.body}`);
  }

  const adminCookie = loginUser(SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD);
  const customerCookie = loginUser(SEED_CUSTOMER_EMAIL, SEED_CUSTOMER_PASSWORD);

  const settingsPayload = JSON.stringify({
    mode: API_CACHE_MODE,
    fixedThreshold: FIXED_THRESHOLD,
  });
  const settingsRes = http.patch(`${API_BASE_URL}/semantic-cache/settings`, settingsPayload, {
    headers: authHeaders(adminCookie),
    jar: new http.CookieJar(),
    timeout: '15s',
  });
  if (settingsRes.status !== 200) {
    throw new Error(
      `Failed to update semantic cache settings: ${settingsRes.status} ${settingsRes.body}`,
    );
  }

  if (CLEAR_CACHE_ON_START) {
    const clearRes = http.del(`${API_BASE_URL}/semantic-cache/entries`, null, {
      headers: authHeaders(adminCookie),
      jar: new http.CookieJar(),
      timeout: '15s',
    });
    if (clearRes.status !== 200) {
      throw new Error(`Failed to clear semantic cache: ${clearRes.status} ${clearRes.body}`);
    }
  }

  const kbRes = http.get(`${API_BASE_URL}/knowledge-base/documents`, {
    headers: authHeaders(adminCookie),
    jar: new http.CookieJar(),
    timeout: '15s',
  });
  const docIdToSourceId = {};
  if (kbRes.status === 200) {
    const docs = kbRes.json();
    if (Array.isArray(docs)) {
      for (const doc of docs) {
        if (doc && doc.id && doc.metadata && typeof doc.metadata.source_id === 'string') {
          docIdToSourceId[doc.id] = doc.metadata.source_id;
        }
      }
    }
  }

  const llm = resolveLlmMetadata(adminCookie);

  return { docIdToSourceId, customerCookie, llm };
}

export function ensureVuDialog(customerCookie) {
  if (vuDialogId) {
    return vuDialogId;
  }
  const res = http.post(
    `${API_BASE_URL}/dialogs`,
    JSON.stringify({ title: `LoadTest VU ${__VU}` }),
    {
      headers: authHeaders(customerCookie),
      jar: new http.CookieJar(),
      timeout: REQUEST_TIMEOUT,
    },
  );
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`Failed to create VU dialog: ${res.status} ${res.body}`);
  }
  vuDialogId = res.json('id');
  return vuDialogId;
}

export function executeQuery(dialogId, item, docIdToSourceId, customerCookie, vus = 1) {
  const tags = {
    cache_mode: CACHE_MODE,
    query_type: item.type,
    category: item.category,
  };

  const payload = {
    content: item.query,
    category: item.category,
    cacheMode: API_CACHE_MODE,
    parentMessageId: null,
    ...(API_CACHE_MODE === 'fixed' ? { fixedThresholdOverride: FIXED_THRESHOLD } : {}),
    ...(MODEL ? { model: MODEL } : {}),
  };

  const res = http.post(`${API_BASE_URL}/dialogs/${dialogId}/messages`, JSON.stringify(payload), {
    headers: authHeaders(customerCookie),
    jar: new http.CookieJar(),
    timeout: REQUEST_TIMEOUT,
    tags,
  });

  queryLatencyMs.add(res.timings.duration, tags);

  const ok = check(res, {
    'status is 200': (r) => r.status === 200,
    'has assistant content': (r) => {
      if (r.status !== 200) return false;
      const body = r.json();
      return Boolean(body?.assistantMessage?.content);
    },
  });

  if (!ok) {
    responseAccuracy.add(false, tags);
    return;
  }

  const body = res.json();
  const cache = body?.cache || {};
  const isHit = cache.status === 'HIT';
  cacheHitRate.add(isHit, tags);

  const usage = body?.assistantMessage?.usage || {};
  const promptTokens = Number(usage.promptTokens || 0);
  const completionTokens = Number(usage.completionTokens || 0);
  const totalTokens = Number(usage.totalTokens || promptTokens + completionTokens);

  if (isHit) {
    const matched = cache.matchedQuery
      ? queryToRecord.get(String(cache.matchedQuery).trim())
      : null;
    const isFalseHit = Boolean(
      item.type === 'hard_negative' || (matched && matched.intent !== item.intent),
    );
    cacheFalseHitRate.add(isFalseHit, tags);
    if (item.type === 'hard_negative') {
      hardNegativeFalseHitRate.add(true, tags);
    }
    if (item.type === 'paraphrase') {
      paraphraseHitRate.add(true, tags);
    }

    const linkedDocIds = Array.isArray(cache.knowledgeSourceIds) ? cache.knowledgeSourceIds : [];
    const linkedSourceIds = linkedDocIds.map((id) => docIdToSourceId[id]).filter(Boolean);
    const hasExpectedSource = linkedSourceIds.includes(item.expected_source_id);
    if (Object.keys(docIdToSourceId).length > 0) {
      cacheSourceLinkageRate.add(hasExpectedSource, tags);
    }

    responseAccuracy.add(!isFalseHit, tags);

    const savedPrompt = Math.round(BASELINE_TOKENS_PER_REQ * PROMPT_TOKEN_SHARE);
    const savedCompletion = BASELINE_TOKENS_PER_REQ - savedPrompt;
    tokensSaved.add(BASELINE_TOKENS_PER_REQ, tags);
    estimatedCostSavedUsd.add(computeCostUsd(savedPrompt, savedCompletion), tags);
  } else {
    if (item.type === 'hard_negative') {
      hardNegativeFalseHitRate.add(false, tags);
    }
    if (item.type === 'paraphrase') {
      paraphraseHitRate.add(false, tags);
    }
    responseAccuracy.add(true, tags);

    if (totalTokens > 0) {
      tokensConsumed.add(totalTokens, tags);
      estimatedCostUsd.add(computeCostUsd(promptTokens, completionTokens), tags);
    }

    if (MAX_LLM_RPM > 0 && vus > 0) {
      const targetCycleSec = (vus * 60) / MAX_LLM_RPM;
      const elapsedSec = (res.timings?.duration || 0) / 1000;
      const paceSleepSec = targetCycleSec - elapsedSec;
      if (paceSleepSec > 0) {
        sleep(paceSleepSec);
      }
    }
  }
}

function metricValue(data, name, stat) {
  const metric = data.metrics?.[name];
  if (!metric || !metric.values) return 0;
  return Number(metric.values[stat] ?? 0);
}

function formatTimestampForFilename(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    '-',
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('');
}

function csvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSummaryOutputs(data, meta) {
  const now = new Date();
  const durationSec = Number(((data.state?.testRunDurationMs || 0) / 1000).toFixed(2));
  const totalReqs = metricValue(data, 'http_reqs', 'count');
  const rps = durationSec > 0 ? Number((totalReqs / durationSec).toFixed(3)) : 0;
  const llm = data.setup_data?.llm || {
    provider: (__ENV.LLM_PROVIDER || __ENV.FALLBACK_LLM_PROVIDER || 'lmstudio').trim(),
    providerName: __ENV.LLM_PROVIDER || __ENV.FALLBACK_LLM_PROVIDER ? 'env-fallback' : 'mock-llm',
    model: MODEL || (__ENV.FALLBACK_LLM_MODEL || 'support-llm').trim(),
    modelOverride: MODEL || null,
    baseUrl: (__ENV.FALLBACK_LLM_BASE_URL || '').trim() || null,
    fallbackProvider: null,
    fallbackModel: null,
    source: 'env-fallback',
  };

  const summary = {
    testType: meta.testType,
    cacheMode: CACHE_MODE,
    apiCacheMode: API_CACHE_MODE,
    fixedThreshold: FIXED_THRESHOLD,
    llm,
    ...(meta.extraSummary || {}),
    totalRequests: totalReqs,
    durationSeconds: durationSec,
    rps,
    errorRate: Number(metricValue(data, 'http_req_failed', 'rate').toFixed(4)),
    latencyMs: {
      p50: Number(metricValue(data, 'query_latency_ms', 'med').toFixed(2)),
      p95: Number(metricValue(data, 'query_latency_ms', 'p(95)').toFixed(2)),
      p99: Number(metricValue(data, 'query_latency_ms', 'p(99)').toFixed(2)),
      avg: Number(metricValue(data, 'query_latency_ms', 'avg').toFixed(2)),
    },
    cacheHitRate: Number(metricValue(data, 'cache_hit_rate', 'rate').toFixed(4)),
    cacheFalseHitRate: Number(metricValue(data, 'cache_false_hit_rate', 'rate').toFixed(4)),
    hardNegativeFalseHitRate: Number(
      metricValue(data, 'hard_negative_false_hit_rate', 'rate').toFixed(4),
    ),
    paraphraseHitRate: Number(metricValue(data, 'paraphrase_hit_rate', 'rate').toFixed(4)),
    cacheSourceLinkageRate: Number(
      metricValue(data, 'cache_source_linkage_rate', 'rate').toFixed(4),
    ),
    responseAccuracy: Number(metricValue(data, 'response_accuracy', 'rate').toFixed(4)),
    tokensSaved: metricValue(data, 'tokens_saved', 'count'),
    tokensConsumed: metricValue(data, 'tokens_consumed', 'count'),
    estimatedCostUsd: Number(metricValue(data, 'estimated_cost_usd', 'count').toFixed(6)),
    estimatedCostSavedUsd: Number(
      metricValue(data, 'estimated_cost_saved_usd', 'count').toFixed(6),
    ),
    timestamp: now.toISOString(),
  };

  const csvHeader = [
    'test_type',
    'cache_mode',
    'fixed_threshold',
    'llm_provider',
    'llm_provider_name',
    'llm_model',
    'total_requests',
    'duration_s',
    'rps',
    'error_rate',
    'p50_ms',
    'p95_ms',
    'p99_ms',
    'cache_hit_rate',
    'false_hit_rate',
    'hard_negative_false_hit_rate',
    'paraphrase_hit_rate',
    'response_accuracy',
    'tokens_saved',
    'tokens_consumed',
    'estimated_cost_usd',
    'estimated_cost_saved_usd',
  ].join(',');

  const csvRow = [
    summary.testType,
    summary.cacheMode,
    summary.fixedThreshold,
    summary.llm.provider,
    summary.llm.providerName,
    summary.llm.model,
    summary.totalRequests,
    summary.durationSeconds,
    summary.rps,
    summary.errorRate,
    summary.latencyMs.p50,
    summary.latencyMs.p95,
    summary.latencyMs.p99,
    summary.cacheHitRate,
    summary.cacheFalseHitRate,
    summary.hardNegativeFalseHitRate,
    summary.paraphraseHitRate,
    summary.responseAccuracy,
    summary.tokensSaved,
    summary.tokensConsumed,
    summary.estimatedCostUsd,
    summary.estimatedCostSavedUsd,
  ]
    .map(csvCell)
    .join(',');

  const outputDir = (__ENV.SUMMARY_DIR || meta.outputDir || 'tests/load/results').replace(
    /\/+$/,
    '',
  );
  const fileStem = meta.timestamped
    ? `${meta.testType}-${CACHE_MODE}-${formatTimestampForFilename(now)}`
    : `${meta.testType}-${CACHE_MODE}`;
  const jsonPath = __ENV.SUMMARY_JSON || `${outputDir}/${fileStem}.json`;
  const csvPath = __ENV.SUMMARY_CSV || `${outputDir}/${fileStem}.csv`;

  const banner = [
    '',
    `=== SemCache ${meta.testType.toUpperCase()} Summary (cache_mode=${CACHE_MODE}) ===`,
    `LLM: ${summary.llm.provider} (${summary.llm.providerName}) / ${summary.llm.model} [${summary.llm.source}]`,
    `Requests: ${summary.totalRequests} | Duration: ${summary.durationSeconds}s | RPS: ${summary.rps} | Error Rate: ${(summary.errorRate * 100).toFixed(2)}%`,
    `Latency (ms): p50=${summary.latencyMs.p50} | p95=${summary.latencyMs.p95} | p99=${summary.latencyMs.p99}`,
    `Cache Hit Rate: ${(summary.cacheHitRate * 100).toFixed(2)}% | False-Hit Rate: ${(summary.cacheFalseHitRate * 100).toFixed(2)}% | Accuracy: ${(summary.responseAccuracy * 100).toFixed(2)}%`,
    `Tokens Saved: ${summary.tokensSaved} | Tokens Consumed: ${summary.tokensConsumed} | Cost Saved: $${summary.estimatedCostSavedUsd.toFixed(4)}`,
    `Exported JSON: ${jsonPath}`,
    `Exported CSV : ${csvPath}`,
    '',
  ].join('\n');

  return {
    stdout: banner,
    [jsonPath]: JSON.stringify(summary, null, 2),
    [csvPath]: `${csvHeader}\n${csvRow}\n`,
  };
}
