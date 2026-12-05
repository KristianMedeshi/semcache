import {
  baseEnvSchema,
  checkDatabaseUrl,
  checkInternalSecret,
  defaultString,
  optionalString,
  positiveInt,
  z,
} from '@semcache/shared-config';

export const benchmarkEnvSchema = baseEnvSchema
  .extend({
    BENCHMARK_SERVICE_HOST: optionalString(),
    BENCHMARK_SERVICE_PORT: positiveInt('BENCHMARK_SERVICE_PORT').optional(),
    DATABASE_URL: defaultString(''),
    INTERNAL_SERVICE_SECRET: defaultString(''),
    API_GATEWAY_URL: defaultString('http://127.0.0.1:3000'),
    BENCHMARK_REQUEST_ORIGIN: optionalString(),
    BENCHMARK_DATASET_PATH: optionalString(),
    PROMETHEUS_URL: defaultString('http://127.0.0.1:9090'),
    GRAFANA_URL: defaultString('http://localhost:3100'),
    BENCHMARK_REQUEST_TIMEOUT_MS: positiveInt('BENCHMARK_REQUEST_TIMEOUT_MS').default(120_000),
    BENCHMARK_RESULTS_DIR: optionalString(),
  })
  .superRefine((data, ctx) => {
    checkDatabaseUrl(data, ctx);
    checkInternalSecret(data, ctx);
  });

export type BenchmarkEnv = z.infer<typeof benchmarkEnvSchema>;
