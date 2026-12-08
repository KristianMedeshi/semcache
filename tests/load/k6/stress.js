import exec from 'k6/execution';
import {
  CACHE_MODE,
  buildSummaryOutputs,
  dataset,
  ensureVuDialog,
  executeQuery,
  setupEnvironment,
} from './common.js';

const STRESS_EXECUTOR = (__ENV.STRESS_EXECUTOR || 'ramping-arrival-rate').trim().toLowerCase();
const START_RATE = Number.parseInt(__ENV.START_RATE || '1', 10);
const TIME_UNIT = __ENV.TIME_UNIT || '1s';
const PRE_ALLOCATED_VUS = Number.parseInt(__ENV.PRE_ALLOCATED_VUS || '20', 10);
const MAX_VUS = Number.parseInt(__ENV.MAX_VUS || '80', 10);

const DEFAULT_STAGES =
  STRESS_EXECUTOR === 'ramping-vus'
    ? '30s:5,60s:15,60s:30,30s:0'
    : '30s:2,60s:5,60s:10,60s:15,60s:20,30s:0';
const RAMP_STAGES_RAW = __ENV.RAMP_STAGES || DEFAULT_STAGES;

function parseStages(raw) {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const [duration, targetStr] = part.split(':').map((s) => s.trim());
      const target = Number.parseInt(targetStr, 10);
      if (!duration || Number.isNaN(target) || target < 0) {
        throw new Error(`Invalid RAMP_STAGES item "${part}", expected "<duration>:<target>"`);
      }
      return { duration, target };
    });
}

const stages = parseStages(RAMP_STAGES_RAW);

const scenarioConfig =
  STRESS_EXECUTOR === 'ramping-vus'
    ? {
        executor: 'ramping-vus',
        startVUs: 1,
        stages,
        gracefulRampDown: '15s',
      }
    : {
        executor: 'ramping-arrival-rate',
        startRate: START_RATE,
        timeUnit: TIME_UNIT,
        preAllocatedVUs: PRE_ALLOCATED_VUS,
        maxVUs: MAX_VUS,
        stages,
      };

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  tags: {
    cache_mode: CACHE_MODE,
    test_type: 'stress',
  },
  scenarios: {
    stress: scenarioConfig,
  },
  thresholds: {
    http_req_failed: ['rate<0.10'],
  },
};

export function setup() {
  return setupEnvironment();
}

export default function (data) {
  const index = exec.scenario.iterationInTest % dataset.length;
  const item = dataset[index];
  const dialogId = ensureVuDialog(data.customerCookie);
  executeQuery(dialogId, item, data.docIdToSourceId, data.customerCookie);
}

export function handleSummary(data) {
  return buildSummaryOutputs(data, {
    testType: 'stress',
    outputDir: 'results/stress',
    timestamped: true,
    extraSummary: {
      stressConfig:
        STRESS_EXECUTOR === 'ramping-vus'
          ? {
              executor: STRESS_EXECUTOR,
              startVUs: 1,
              stages,
              gracefulRampDown: '15s',
            }
          : {
              executor: STRESS_EXECUTOR,
              startRate: START_RATE,
              timeUnit: TIME_UNIT,
              preAllocatedVUs: PRE_ALLOCATED_VUS,
              maxVUs: MAX_VUS,
              stages,
            },
    },
  });
}
