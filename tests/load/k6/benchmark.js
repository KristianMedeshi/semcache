import exec from 'k6/execution';
import {
  CACHE_MODE,
  buildSummaryOutputs,
  dataset,
  ensureVuDialog,
  executeQuery,
  setupEnvironment,
} from './common.js';

const VUS = Number.parseInt(__ENV.VUS || '4', 10);
const TOTAL_REQUESTS = Math.min(
  dataset.length,
  Math.max(1, Number.parseInt(__ENV.TOTAL_REQUESTS || String(dataset.length), 10)),
);
const MAX_DURATION = __ENV.MAX_DURATION || '60m';

function selectDeterministicSubset(records, limit) {
  if (limit >= records.length) {
    return records;
  }
  const baseCount = Math.max(1, Math.round(limit * 0.5));
  const paraCount = Math.round(limit * 0.4);
  const hnCount = Math.max(0, limit - baseCount - paraCount);

  const bases = records.filter((r) => r.type === 'base').slice(0, baseCount);
  const selectedBaseIntents = new Set(bases.map((r) => r.intent));
  const selectedBaseCategories = new Set(bases.map((r) => r.category));

  const allParas = records.filter((r) => r.type === 'paraphrase');
  const paras = [
    ...allParas.filter((r) => selectedBaseIntents.has(r.intent)),
    ...allParas.filter((r) => !selectedBaseIntents.has(r.intent)),
  ].slice(0, paraCount);

  const allHns = records.filter((r) => r.type === 'hard_negative');
  const hns = [
    ...allHns.filter((r) => selectedBaseCategories.has(r.category)),
    ...allHns.filter((r) => !selectedBaseCategories.has(r.category)),
  ].slice(0, hnCount);

  return [...bases, ...paras, ...hns];
}

const activeWorkload = selectDeterministicSubset(dataset, TOTAL_REQUESTS);

export const options = {
  tags: {
    cache_mode: CACHE_MODE,
    test_type: 'benchmark',
  },
  scenarios: {
    benchmark: {
      executor: 'shared-iterations',
      vus: VUS,
      iterations: activeWorkload.length,
      maxDuration: MAX_DURATION,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
  },
};

export function setup() {
  return setupEnvironment();
}

export default function (data) {
  const index = exec.scenario.iterationInTest;
  const item = activeWorkload[index];
  if (!item) {
    return;
  }
  const dialogId = ensureVuDialog(data.customerCookie);
  executeQuery(dialogId, item, data.docIdToSourceId, data.customerCookie, VUS);
}

export function handleSummary(data) {
  return buildSummaryOutputs(data, { testType: 'benchmark' });
}
