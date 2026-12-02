# Benchmark Service Architecture

`benchmark-service` (`apps/benchmark-service`) is an independent NestJS TCP microservice (`ServiceName.BENCHMARK_SERVICE`, TCP port `3007`, Prometheus `/metrics` port `9107`) that executes asynchronous, multi-mode semantic cache load tests against `api-gateway` and persists per-mode telemetry in PostgreSQL.

---

## 1. Inter-Service & HTTP Flow

1. **Trigger (`POST /benchmarks`)**:
   - Admin submits `GatewayStartBenchmarkRunDto` (`totalRequests`, `modes`, optional `concurrency`, `fixedThreshold`, `model`, `clearCacheBeforeEachMode`, `ensureKbIngested`).
   - `GatewayBenchmarksController` (guarded by `GatewayAccessPolicy.manageBenchmarks`, `ADMIN` only) forwards `SERVICE_TCP_PATTERNS.BENCHMARKS_START` over `Transport.TCP` with signed internal identity headers plus transient `authCookie` and `requestOrigin`.
   - `BenchmarkService` creates a `benchmark_runs` row (`queued`) and `benchmark_mode_results` rows (`pending`), launches `BenchmarkRunnerService.launch(...)` without awaiting completion, and returns **`202 Accepted`**.

2. **Background Execution**:
   - `BenchmarkRunnerService` loads `tests/load/data/dataset_2000.jsonl` and selects a deterministic subset (~50% `base`, ~40% `paraphrase`, ~10% `hard_negative`, ordered `base` first so cache warm-up precedes paraphrase and hard-negative evaluation).
   - Optionally triggers `POST /knowledge-base/seed/telecom` so `knowledge-base-service` idempotently ingests any missing `source_id` documents from `tests/load/data/telecom-kb.md`.
   - For each selected `CacheMode` (`disabled`, `fixed`, `adaptive`):
     - Updates semantic cache settings (`PATCH /semantic-cache/settings`) and optionally clears entries (`DELETE /semantic-cache/entries`).
     - Runs a bounded worker pool (`concurrency` virtual users), creating a dialog per VU (`POST /dialogs`) and sending queries (`POST /dialogs/:id/messages`).
     - Traffic flows through `api-gateway`, so `MetricsService`, Prometheus, Grafana, and PostgreSQL record real metrics automatically.
     - Computes latency percentiles (`min`, `avg`, `p50`, `p95`, `p99`, `max`), `rps`, `errorRate`, `cacheHitRate`, `paraphraseHitRate`, `cacheFalseHitRate`, `hardNegativeFalseHitRate`, `cacheSourceLinkageRate`, `responseAccuracy`, token/cost savings, DB snapshots (`/semantic-cache/stats`, `/dialogs/stats`), best-effort Prometheus HTTP API snapshots (`/api/v1/query`), and time-scoped Grafana deep links (`/d/semcache-overview?from=...&to=...`).
   - Restores the original semantic cache settings in `finally`.

3. **Real-Time SSE Streaming & Admin UI**:
   - The Frontend Admin UI (`AdminBenchmarksPanel` in `apps/frontend/src/features/admin/ui/admin-benchmarks-panel.tsx`) subscribes to `GET /benchmarks/:id/stream` via `EventSource` while `status` is `queued` or `running`, updates the TanStack Query cache live, shows a progress bar, fires a completion/failure `sonner` toast when finished, and renders side-by-side mode comparison tables, charts, Grafana links, and run history.

---

## 2. TCP Patterns & REST Endpoints

| REST Endpoint (`api-gateway`, `ADMIN` only) | TCP Pattern (`SERVICE_TCP_PATTERNS`) | Purpose |
| :--- | :--- | :--- |
| `GET /benchmarks/dataset` | `benchmarks.dataset.info` | Dataset counts, KB availability, Grafana base URL |
| `POST /benchmarks` | `benchmarks.start` | Start background benchmark run (`202 Accepted`) |
| `GET /benchmarks` | `benchmarks.list` | List historical and active runs |
| `GET /benchmarks/:id` | `benchmarks.get` | Get run status & per-mode metrics |
| `GET /benchmarks/:id/stream` | `benchmarks.stream` | Stream real-time run progress over SSE |
| `POST /benchmarks/:id/cancel` | `benchmarks.cancel` | Abort an active run |
| `DELETE /benchmarks/:id` | `benchmarks.delete` | Delete a finished run |
| `DELETE /benchmarks` | `benchmarks.deleteAll` | Delete all finished runs |

---

## 3. Database Schema & Migrations

`benchmark-service` owns two isolated PostgreSQL tables (Drizzle ORM, migrations table `__drizzle_migrations_benchmark`):
- `benchmark_runs`
- `benchmark_mode_results` (FK `run_id -> benchmark_runs.id` with `ON DELETE CASCADE`)

---

## 4. Environment Variables

- `BENCHMARK_SERVICE_HOST` / `BENCHMARK_SERVICE_PORT` (default `127.0.0.1:3007`)
- `METRICS_PORT` (default `9107`)
- `API_GATEWAY_URL` (default `http://127.0.0.1:3000`)
- `BENCHMARK_REQUEST_ORIGIN` (optional `Origin` header for CSRF validation)
- `BENCHMARK_DATASET_PATH` / `BENCHMARK_KB_PATH` (optional overrides)
- `PROMETHEUS_URL` (default `http://127.0.0.1:9090`)
- `GRAFANA_URL` (default `http://localhost:3100`)
- `BENCHMARK_REQUEST_TIMEOUT_MS` (default `90000`)
