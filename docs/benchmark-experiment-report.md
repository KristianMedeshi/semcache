# SemCache Experimental Evaluation & KB Invalidation Verification Report

This report documents the comparative evaluation of **SemCache** across `disabled` (no cache), `fixed` (`0.90`), and `adaptive` semantic caching modes, together with live end-to-end knowledge-base cache invalidation verification.

---

## 1. Experimental Setup

- **Run ID:** `c3f8d4c2-4574-46a1-8223-a6af7b5fa0a5`
- **Exported Raw Artifact:** [`results/benchmark-20261205-145417-c3f8d4c2.json`](../results/benchmark-20261205-145417-c3f8d4c2.json)
- **Execution Window:** `2026-12-05T14:42:38.264Z` → `2026-12-05T14:54:17.772Z` (~11 min 40 s total for 6,000 requests)
- **Dataset:** [`data/dataset_2000.jsonl`](../data/dataset_2000.jsonl) — 2,000 unique customer support queries grounded in [`data/telecom-kb.md`](../data/telecom-kb.md) (21/21 canonical KB `source_id`s, English & Ukrainian):
  - **800 `base`** (40%) — mutually separated cold-miss queries across all 4 categories
  - **1,000 `paraphrase`** (50%) — semantic paraphrases sharing `(category, intent, expected_source_id)`
  - **200 `hard_negative`** (10%) — lexically related edge-case / out-of-policy traps that must miss
- **Workload Configuration:**
  - Modes executed sequentially: `disabled` → `fixed` → `adaptive`
  - Requests per mode: `2,000` (`6,000` total planned, `6,000` completed, `0` failed)
  - Concurrency: `16` virtual users (two-phase warmup/evaluation barrier: `base` queries warm cache before `paraphrase` + `hard_negative` evaluation)
  - Outbound LLM rate limit: `900` RPM (`LlmRpmLimiter` with cache-hit slot refunds)
  - Cache cleared before each mode: `true`
  - KB ingestion verified before run: `true` (21 telecom KB documents)
- **Embedding Model:** `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (384-dim L2-normalized, `pgvector` HNSW cosine index)
- **Saved Semantic Cache Settings Snapshot (`cacheSettings`):**
  - `fixedThreshold`: `0.90`
  - `adaptiveBaseThreshold`: `0.78`
  - `minAdaptiveThreshold` – `maxAdaptiveThreshold`: `0.72` – `0.92`
  - `densityWeight`: `0.06` (`densityKNeighbors`: `5`)
  - `categoryWeights`: `billing: +0.03`, `account_management: +0.02`, `technical_support: 0`, `product_inquiry: -0.02`, `general: -0.03`

---

## 2. Comparative Results (All 6 Thesis Metrics)

| Metric | Disabled (No Cache) | Fixed (`0.90`) | Adaptive (Defaults) | Adaptive vs. Disabled |
| :--- | :---: | :---: | :---: | :---: |
| **Completed / Failed** | 2,000 / 0 (0.0%) | 2,000 / 0 (0.0%) | 2,000 / 0 (0.0%) | 100% reliability |
| **Cache Hit Rate** | 0.00% (0 / 2,000) | 47.95% (959 / 2,000) | **50.00%** (1,000 / 2,000) | +50.00 pp (+2.05 pp vs. Fixed) |
| **Paraphrase Hit Rate** | 0.00% | 95.90% (959 / 1,000) | **100.00%** (1,000 / 1,000) | +4.10 pp vs. Fixed |
| **Cache False-Hit Rate** | 0.00% | 0.00% | **0.00%** | 0 false hits |
| **Hard-Negative False-Hit Rate** | 0.00% | 0.00% | **0.00%** | 200 / 200 traps rejected |
| **KB Source Linkage Rate** | — | 96.35% | **96.40%** | Verified KB source binding |
| **Response Accuracy** | 100.00% | 100.00% | **100.00%** | No accuracy degradation |
| **Tokens Consumed** | 2,447,710 | 1,251,598 | **1,207,738** | **-50.66%** (-1,239,972 tokens) |
| **Estimated LLM Cost (USD)** | $0.674957 | $0.339155 | **$0.328693** | **-51.30%** (-$0.346264) |
| **Latency `p50` (ms)** | 1,779.38 | 1,149.98 | **382.72** | **-78.49%** (4.65× faster) |
| **Latency `p95` (ms)** | 2,468.60 | 2,541.54 | **2,239.06** | -9.30% |
| **Latency `p99` (ms)** | 2,953.16 | 4,686.62 | **2,544.33** | -13.84% |
| **Latency `min` / `avg` (ms)** | 698.19 / 1,800.19 | 18.78 / 1,029.44 | **20.35 / 897.95** | -50.12% avg latency |
| **Throughput (RPS)** | 8.505 | 7.403 | **11.368** | **+33.66%** (+53.56% vs. Fixed) |
| **Total Mode Duration** | 235.1 s | 270.2 s | **175.9 s** | **-25.18%** |
| **DB Cache Entries / Hits** | 0 / 0 | 1,041 / 959 | **1,000 / 1,000** | Exact 1:1 cold-miss storage |

---

## 3. Thesis Hypothesis Validation

Evaluated automatically by `evaluateHypotheses` in [`apps/benchmark-service/src/benchmark/benchmark-stats.util.ts`](../apps/benchmark-service/src/benchmark/benchmark-stats.util.ts):

| Hypothesis | Target | Observed Result | Status |
| :--- | :--- | :--- | :---: |
| **H1:** Adaptive hit rate ≥ Fixed (`0.90`) | `adaptive >= 47.95%` | **50.00%** vs. **47.95%** (`+2.05 pp`) | **Passed** |
| **H2:** False-hit rate reduced ≥ 2× | `adaptive <= fixed / 2` (or both `0.0%`) | **0.00%** in both adaptive and fixed modes | **Passed** |
| **H3:** LLM call cost reduced ≥ 40% | `costReduction >= 40.0%` | **51.30%** LLM cost reduction vs. no-cache | **Passed** |

**Overall Verdict:** `allPassed: true` (3 / 3 hypotheses passed).

---

## 4. Knowledge Base Cache Invalidation Verification

Cache invalidation upon knowledge-base updates is verified across three testing layers:

### 4.1 Live End-to-End Invalidation Probe (Run `c3f8d4c2`)

Executed immediately after the comparative modes by `executeInvalidationVerification` in [`apps/benchmark-service/src/benchmark/benchmark-runner.service.ts`](../apps/benchmark-service/src/benchmark/benchmark-runner.service.ts):

1. **Seed & Initial Query:** A probe KB document (`documentId: 1113f258-b8b6-414d-93bd-f7e634ace852`) was ingested and queried → **`initialStatus: "MISS"`** (response generated by LLM and stored in `semantic_cache_entries` bound to `1113f258-b8b6-414d-93bd-f7e634ace852` in `semantic_cache_entry_sources`).
2. **Warm Cache Hit Verification:** Re-querying the same question hit the semantic cache → **`warmHitStatus: "HIT"`**.
3. **KB Document Reprocess & Automatic Invalidation:** Updating/reprocessing the KB document triggered `knowledge-base-service` → TCP `cache.invalidate.bySources` → `semantic-cache-service` removal of all cache entries linked to `1113f258-b8b6-414d-93bd-f7e634ace852`.
4. **Post-Update Freshness Verification:** Re-querying the same question after the KB update bypassed the invalidated cache and regenerated a fresh answer → **`postUpdateStatus: "MISS"`**.
5. **Probe Outcome:** `passed: true`, `invalidated: true`, `durationMs: 1592`, `errorMessage: null`.

### 4.2 Automated Unit & Real-PostgreSQL Integration Tests

- **Unit tests:** [`apps/knowledge-base-service/src/knowledge-base/knowledge-base.service.spec.ts`](../apps/knowledge-base-service/src/knowledge-base/knowledge-base.service.spec.ts) verifies `cache.invalidate.bySources` on document reprocess/delete and `cache.invalidate.unlinked` on upload/reprocess.
- **Real PostgreSQL + `pgvector` integration test:** [`tests/integration/kb-invalidation-flow.integration.spec.ts`](../tests/integration/kb-invalidation-flow.integration.spec.ts) (`pnpm test:integration`) verifies end-to-end `semantic_cache_entry_sources` source binding and selective invalidation against a real PostgreSQL 17 + `pgvector` database.
