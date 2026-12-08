# SemCache Isolated Load-Testing Suite

Isolated Docker Compose stack running production microservice builds with real seeded-user authentication, labeled 2,000-query English telecom dataset, Prometheus + Grafana observability, and k6 comparative/stress suites.

## Layout

| Path                                                             | Purpose                                                                                   |
| :--------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| [`docker-compose.loadtest.yml`](./docker-compose.loadtest.yml)   | Isolated stack (`semcache-loadtest` project, ports `13000`/`15432`/`19090`/`13100`)       |
| [`.env.example`](./.env.example)                                 | Template for seeded credentials & load-test endpoints (`tests/load/.env`)                 |
| [`mock-llm/server.mjs`](./mock-llm/server.mjs)                   | Standalone OpenAI-compatible mock LLM sidecar for high-RPS runs without cloud rate limits |
| [`../../data/telecom-kb.md`](../../data/telecom-kb.md)           | Dedicated telecom KB with 21 stable `source_id` markers                                   |
| [`../../data/dataset_2000.jsonl`](../../data/dataset_2000.jsonl) | 2,000 English queries (800 `base`, 1,000 `paraphrase`, 200 `hard_negative`)               |
| [`../../data/dataset_500.jsonl`](../../data/dataset_500.jsonl)   | 500-query subset (200 `base`, 250 `paraphrase`, 50 `hard_negative`, ordered by type)      |
| [`../../data/dataset_100.jsonl`](../../data/dataset_100.jsonl)   | 100-query subset (40 `base`, 50 `paraphrase`, 10 `hard_negative`, ordered by type)        |
| [`../../data/dataset_20.jsonl`](../../data/dataset_20.jsonl)     | 20-query subset (8 `base`, 10 `paraphrase`, 2 `hard_negative`, ordered by type)           |
| [`scripts/auth.mjs`](./scripts/auth.mjs)                         | Real `POST /auth/login` session cookie & `Origin` helper                                  |
| [`scripts/bootstrap.mjs`](./scripts/bootstrap.mjs)               | Waits for health, runs migrations/seeds, logs in as admin, ingests KB                     |
| [`scripts/clear-cache.mjs`](./scripts/clear-cache.mjs)           | Logs in as admin and clears `semantic_cache_entries` between runs                         |
| [`scripts/set-cache-mode.mjs`](./scripts/set-cache-mode.mjs)     | Logs in as admin and switches `none` / `fixed` / `adaptive`                               |
| [`k6/benchmark.js`](./k6/benchmark.js)                           | Deterministic comparative benchmark (base queries before paraphrases/negatives)           |
| [`k6/stress.js`](./k6/stress.js)                                 | Ramping RPS / VU stress test                                                              |
| [`monitoring/`](./monitoring/)                                   | Prometheus scrape/remote-write config & Grafana dashboard provisioning                    |
| [`results/`](./results/)                                         | Exported JSON run summaries                                                               |

## Quick Start

1. **Create and load credentials (`tests/load/.env`):**

   ```bash
   cp tests/load/.env.example tests/load/.env
   set -a; source tests/load/.env; set +a
   ```

2. **Start & seed the isolated environment:**

   ```bash
   docker compose -f tests/load/docker-compose.loadtest.yml up -d --build
   node tests/load/scripts/bootstrap.mjs
   ```

   - Grafana UI: `http://localhost:13100` (login: `admin` / `admin`)
   - Prometheus UI: `http://localhost:19090`
   - API Gateway: `http://localhost:13000`

   _(To run against OpenRouter instead of the `mock-llm` sidecar, start with `FALLBACK_LLM_PROVIDER=openrouter FALLBACK_LLM_MODEL=openrouter/free FALLBACK_LLM_API_KEY=<your_key> FALLBACK_LLM_BASE_URL= docker compose -f tests/load/docker-compose.loadtest.yml up -d --build`.)_

3. **Run comparative benchmarks (`none`, `fixed`, `adaptive`) with 2,000 requests per mode:**

   **Option A — via Admin UI (`benchmark-service`, recommended for live cloud LLM APIs):**
   Open `/admin` -> **Load Benchmarks**, select `2000` requests per mode, all 3 modes (`Disabled`, `Fixed`, `Adaptive`), `Max LLM RPM = 900` (enforces <= 1,000 RPM limit on Gemini/OpenRouter while running cache hits unthrottled), and **Verify live KB invalidation after run**. Results are persisted in PostgreSQL, exported to `results/benchmark-<timestamp>-<id>.json`, and linked directly to Grafana (`SemCache Overview`).

   **Option B — via k6 CLI (`tests/load/k6/benchmark.js`) with Prometheus Remote Write:**
   - Against local `mock-llm` (`LLM_MAX_RPM=0`):
     ```bash
     for mode in none fixed adaptive; do
       node tests/load/scripts/clear-cache.mjs
       K6_PROMETHEUS_RW_SERVER_URL=http://127.0.0.1:19090/api/v1/write \
       K6_PROMETHEUS_RW_TREND_STATS="p(50),p(95),p(99),avg,min,max" \
       CACHE_MODE=$mode FIXED_THRESHOLD=0.90 TOTAL_REQUESTS=2000 VUS=4 \
         k6 run --out experimental-prometheus-rw tests/load/k6/benchmark.js
     done
     ```
   - Against live cloud LLM APIs (enforce `MAX_LLM_RPM=900` on cache misses/bypasses):
     ```bash
     for mode in none fixed adaptive; do
       node tests/load/scripts/clear-cache.mjs
       CACHE_MODE=$mode FIXED_THRESHOLD=0.90 TOTAL_REQUESTS=2000 VUS=4 MAX_LLM_RPM=900 \
         k6 run tests/load/k6/benchmark.js
     done
     ```

4. **Run ramping stress test:**

   ```bash
   node tests/load/scripts/clear-cache.mjs
   K6_PROMETHEUS_RW_SERVER_URL=http://127.0.0.1:19090/api/v1/write \
   K6_PROMETHEUS_RW_TREND_STATS="p(50),p(95),p(99),avg,min,max" \
   CACHE_MODE=adaptive \
     k6 run --out experimental-prometheus-rw tests/load/k6/stress.js
   ```

   Stress test summaries are printed to stdout and automatically saved to `results/stress/stress-<mode>-<YYYYMMDD-HHMMSS>.json` (override with `SUMMARY_DIR` or `SUMMARY_JSON`).

5. **Tear down and reset the test database (preserving Prometheus/Grafana metrics & HuggingFace model cache):**

   ```bash
   pnpm loadtest:down
   ```

   _(To also wipe Prometheus, Grafana, and HuggingFace volumes completely, run `docker compose -f tests/load/docker-compose.loadtest.yml down -v`.)_
