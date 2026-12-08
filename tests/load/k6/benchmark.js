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
const MAX_DURATION = __ENV.MAX_DURATION || '60m';
const activeWorkload = dataset;

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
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
