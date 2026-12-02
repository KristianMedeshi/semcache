# API Gateway Route & Role Authorization Matrix

All HTTP/REST endpoints exposed by `api-gateway` (`http://localhost:3000`, Swagger UI at `/docs`) enforce authentication and Role-Based Access Control (RBAC) via `@nestjs/authentication`, `@nestjs/authorization` (`GatewayAccessPolicy`), and downstream microservice policies.

## Role Legend

| Role / Access | Meaning |
| :--- | :--- |
| **Public** | No session cookie required |
| **CUSTOMER, ADMIN** | Any authenticated user (resource ownership enforced where noted) |
| **ADMIN** | Restricted exclusively to `UserRole.ADMIN` (`403 Forbidden` for `CUSTOMER`, `401 Unauthorized` if unauthenticated) |

---

## Health & Observability

| Method | Path | Authorized Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | **Public** | API Gateway health status |
| `GET` | `/metrics` | **Public** | Prometheus exposition metrics |
| `GET` | `/docs` / `/docs-json` | **Public** | Swagger UI and OpenAPI 3.0 JSON |

---

## Authentication & Users (`/auth`, `/users`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | **Public** | `auth.register` | Register a customer account |
| `POST` | `/auth/login` | **Public** | `auth.login` | Authenticate and set `HttpOnly` session cookie |
| `POST` | `/auth/logout` | **CUSTOMER, ADMIN** | `auth.logout` | Terminate current session |
| `GET` | `/auth/me` | **CUSTOMER, ADMIN** | `auth.me` | Get current authenticated user |
| `GET` | `/users/:id` | **CUSTOMER (self), ADMIN (any)** | `users.get` | Get user profile |
| `PATCH` | `/users/:id` | **CUSTOMER (self), ADMIN (any)** | `users.update` | Update email or password |
| `GET` | `/users` | **ADMIN** | `admin.users.list` | List all user accounts |
| `DELETE` | `/users/:id/sessions` | **ADMIN** | `admin.users.revokeSessions` | Revoke all active sessions for a user |

---

## Dialogs & Chat (`/dialogs`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/dialogs` | **CUSTOMER, ADMIN** | `dialogs.create` | Create a new dialog thread |
| `GET` | `/dialogs` | **CUSTOMER, ADMIN** | `dialogs.list` | List own dialog threads |
| `PATCH` | `/dialogs/:id` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.update` | Rename dialog thread |
| `DELETE` | `/dialogs` | **CUSTOMER, ADMIN** | `dialogs.deleteAll` | Delete all own dialogs |
| `DELETE` | `/dialogs/:id` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.delete` | Delete a dialog thread |
| `GET` | `/dialogs/:id/messages` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.messages.list` | List messages in a dialog |
| `POST` | `/dialogs/:id/messages` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.messages.send` | Send message (RAG + semantic cache + LLM) |
| `POST` | `/dialogs/:id/messages/stream` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.messages.stream` | Stream message turn over SSE |
| `POST` | `/dialogs/:id/messages/:messageId/edit` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.messages.edit` | Edit message and branch |
| `POST` | `/dialogs/:id/messages/:messageId/edit/stream` | **CUSTOMER (owner), ADMIN (owner)** | `dialogs.messages.edit.stream` | Stream edited branch over SSE |
| `GET` | `/dialogs/stats` | **ADMIN** | `dialogs.stats.get` | Aggregate dialog, latency, and token analytics |

---

## Knowledge Base (`/knowledge-base`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/knowledge-base/documents` | **CUSTOMER, ADMIN** | `kb.documents.list` | List KB documents |
| `GET` | `/knowledge-base/documents/:id` | **CUSTOMER, ADMIN** | `kb.documents.get` | Get KB document details and chunks |
| `POST` | `/knowledge-base/search` | **CUSTOMER, ADMIN** | `kb.context.retrieve` | Semantic similarity search (RAG preview) |
| `POST` | `/knowledge-base/seed/telecom` | **ADMIN** | `kb.documents.seedTelecom` | Idempotently seed built-in telecom KB |
| `POST` | `/knowledge-base/documents` | **ADMIN** | `kb.documents.upload` | Upload, chunk, and embed a document |
| `POST` | `/knowledge-base/documents/:id/reprocess` | **ADMIN** | `kb.documents.reprocess` | Reprocess document and invalidate linked cache |
| `DELETE` | `/knowledge-base/documents/:id` | **ADMIN** | `kb.documents.delete` | Delete a document and its chunks |
| `DELETE` | `/knowledge-base/documents` | **ADMIN** | `kb.documents.deleteAll` | Reset Knowledge Base (delete all docs & chunks) |

---

## Semantic Cache (`/semantic-cache`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/semantic-cache/settings` | **ADMIN** | `cache.settings.get` | Read cache mode and adaptive thresholds |
| `PATCH` | `/semantic-cache/settings` | **ADMIN** | `cache.settings.update` | Update cache mode and threshold parameters |
| `GET` | `/semantic-cache/stats` | **ADMIN** | `cache.stats.get` | Aggregate cache entries and hit stats |
| `POST` | `/semantic-cache/invalidate/sources` | **ADMIN** | `cache.invalidate.bySources` | Invalidate entries linked to KB document IDs |
| `DELETE` | `/semantic-cache/entries/category/:category` | **ADMIN** | `cache.invalidate.byCategory` | Invalidate entries by query category |
| `DELETE` | `/semantic-cache/entries` | **ADMIN** | `cache.clear.all` | Clear all cached entries |

---

## LLM Providers & Routing (`/llm`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/llm/providers` | **ADMIN** | `llm.providers.list` | List configured LLM providers and models |
| `GET` | `/llm/providers/:id` | **ADMIN** | `llm.providers.get` | Get single LLM provider configuration |
| `POST` | `/llm/providers` | **ADMIN** | `llm.providers.create` | Create provider with encrypted API key |
| `PATCH` | `/llm/providers/:id` | **ADMIN** | `llm.providers.update` | Update provider settings |
| `PUT` | `/llm/providers/:id/api-key` | **ADMIN** | `llm.providers.replaceApiKey` | Rotate encrypted provider API key |
| `POST` | `/llm/providers/:id/test` | **ADMIN** | `llm.providers.test` | Test provider connectivity |
| `DELETE` | `/llm/providers/:id` | **ADMIN** | `llm.providers.delete` | Delete provider |
| `POST` | `/llm/providers/:id/models` | **ADMIN** | `llm.models.create` | Add model to provider |
| `PATCH` | `/llm/providers/:id/models/:modelId` | **ADMIN** | `llm.models.update` | Update provider model |
| `DELETE` | `/llm/providers/:id/models/:modelId` | **ADMIN** | `llm.models.delete` | Delete provider model |
| `GET` | `/llm/settings` | **ADMIN** | `llm.settings.get` | Get active/fallback LLM routing |
| `PATCH` | `/llm/settings` | **ADMIN** | `llm.settings.update` | Update active/fallback LLM routing |

---

## Benchmarks (`/benchmarks`)

| Method | Path | Authorized Roles | TCP Pattern | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/benchmarks/dataset` | **ADMIN** | `benchmarks.dataset.info` | Dataset metadata and Grafana base URL |
| `POST` | `/benchmarks` | **ADMIN** | `benchmarks.start` | Start background multi-mode load test (`202`) |
| `GET` | `/benchmarks` | **ADMIN** | `benchmarks.list` | List active and historical benchmark runs |
| `GET` | `/benchmarks/:id` | **ADMIN** | `benchmarks.get` | Get run status and per-mode metrics |
| `GET` | `/benchmarks/:id/stream` | **ADMIN** | `benchmarks.stream` | Stream real-time run progress over SSE |
| `POST` | `/benchmarks/:id/cancel` | **ADMIN** | `benchmarks.cancel` | Cancel an active benchmark run |
| `DELETE` | `/benchmarks/:id` | **ADMIN** | `benchmarks.delete` | Delete a finished benchmark run |
| `DELETE` | `/benchmarks` | **ADMIN** | `benchmarks.deleteAll` | Reset benchmark history (delete all finished runs) |
