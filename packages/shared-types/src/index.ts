/**
 * Identifier of microservices within the SemCache architecture.
 */
export enum ServiceName {
  API_GATEWAY = 'api-gateway',
  AUTH_SERVICE = 'auth-service',
  DIALOG_SERVICE = 'dialog-service',
  SEMANTIC_CACHE_SERVICE = 'semantic-cache-service',
  LLM_SERVICE = 'llm-service',
  KNOWLEDGE_BASE_SERVICE = 'knowledge-base-service',
  EMBEDDING_SERVICE = 'embedding-service',
  BENCHMARK_SERVICE = 'benchmark-service',
}

/**
 * Role-based access control roles.
 */
export enum UserRole {
  CUSTOMER = 'customer',
  ADMIN = 'admin',
}

/**
 * Authenticated user principal attached to verified requests.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  sessionId: string;
}

/**
 * Internal HTTP headers used exclusively between API Gateway and backend microservices.
 * External requests carrying these headers must have them stripped at the gateway boundary.
 */
export const INTERNAL_AUTH_HEADERS = {
  USER_ID: 'x-internal-user-id',
  USER_EMAIL: 'x-internal-user-email',
  USER_ROLE: 'x-internal-user-role',
  SESSION_ID: 'x-internal-session-id',
  SIGNATURE: 'x-internal-auth-signature',
} as const;

/**
 * High-level customer support query categories used for adaptive semantic threshold tuning.
 */
export enum QueryCategory {
  BILLING = 'billing',
  TECHNICAL_SUPPORT = 'technical_support',
  ACCOUNT_MANAGEMENT = 'account_management',
  PRODUCT_INQUIRY = 'product_inquiry',
  GENERAL = 'general',
}

/**
 * Semantic cache operational regime.
 */
export enum CacheMode {
  DISABLED = 'disabled',
  FIXED = 'fixed',
  ADAPTIVE = 'adaptive',
}

/**
 * Semantic cache lookup outcome status.
 */
export enum CacheHitStatus {
  HIT = 'HIT',
  MISS = 'MISS',
  BYPASS = 'BYPASS',
}

/**
 * Standard metadata attached to semantic cache entries and vector evaluations.
 */
export interface SemanticEvaluationMetadata {
  category: QueryCategory;
  cosineSimilarity: number;
  adaptiveThreshold: number;
  localClusterDensity?: number;
  cacheStatus: CacheHitStatus;
  mode?: CacheMode;
  neighborCount?: number;
}

/**
 * Chat message author roles aligned with OpenRouter/LLM chat completions.
 */
export enum ChatMessageRole {
  SYSTEM = 'system',
  USER = 'user',
  ASSISTANT = 'assistant',
}

/**
 * Supported dynamic LLM provider backends managed by `llm-service`.
 */
export enum LlmProviderType {
  OPENROUTER = 'openrouter',
  GEMINI = 'gemini',
  LM_STUDIO = 'lmstudio',
}

/**
 * Processing lifecycle status for uploaded knowledge base documents.
 */
export enum KnowledgeDocumentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  READY = 'ready',
  FAILED = 'failed',
}

/**
 * Supported document formats for knowledge base content extraction.
 */
export enum KnowledgeDocumentFormat {
  TEXT = 'text',
  MARKDOWN = 'markdown',
  HTML = 'html',
  JSON = 'json',
  PDF = 'pdf',
  DOCX = 'docx',
}

/**
 * Lifecycle status of an asynchronous benchmark run.
 */
export enum BenchmarkRunStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

/**
 * Lifecycle status of a single cache mode execution inside a benchmark run.
 */
export enum BenchmarkModeStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

/**
 * Curated list of zero-cost OpenRouter models permitted in SemCache.
 */
export const FREE_OPENROUTER_MODELS = [
  'openrouter/free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'baidu/ernie-5.5-flash-preview:free',
  'liquid/lfm-3-1.7b:free',
  'recursive/flint-v1.0:free',
] as const;

export type FreeOpenRouterModelId = (typeof FREE_OPENROUTER_MODELS)[number];

/**
 * Standard service health status response type.
 */
export interface HealthCheckStatus {
  service: ServiceName | string;
  status: 'ok' | 'degraded' | 'down';
  timestamp: string;
}

/**
 * Canonical TCP message patterns used for synchronous inter-service communication
 * over NestJS `Transport.TCP`.
 */
export const SERVICE_TCP_PATTERNS = {
  APP_HEALTH: 'app.health',
  AUTH_REGISTER: 'auth.register',
  AUTH_LOGIN: 'auth.login',
  AUTH_LOGOUT: 'auth.logout',
  AUTH_ME: 'auth.me',
  USERS_GET: 'users.get',
  USERS_UPDATE: 'users.update',
  ADMIN_USERS_LIST: 'admin.users.list',
  ADMIN_USERS_REVOKE_SESSIONS: 'admin.users.revokeSessions',
  DIALOGS_CREATE: 'dialogs.create',
  DIALOGS_LIST: 'dialogs.list',
  DIALOGS_UPDATE: 'dialogs.update',
  DIALOGS_DELETE: 'dialogs.delete',
  DIALOGS_DELETE_ALL: 'dialogs.deleteAll',
  DIALOGS_MESSAGES_LIST: 'dialogs.messages.list',
  DIALOGS_MESSAGES_SEND: 'dialogs.messages.send',
  DIALOGS_MESSAGES_STREAM: 'dialogs.messages.stream',
  DIALOGS_MESSAGES_EDIT: 'dialogs.messages.edit',
  DIALOGS_MESSAGES_EDIT_STREAM: 'dialogs.messages.edit.stream',
  DIALOGS_STATS_GET: 'dialogs.stats.get',
  LLM_CHAT: 'llm.chat',
  LLM_CHAT_STREAM: 'llm.chat.stream',
  LLM_PROVIDERS_LIST: 'llm.providers.list',
  LLM_PROVIDERS_GET: 'llm.providers.get',
  LLM_PROVIDERS_CREATE: 'llm.providers.create',
  LLM_PROVIDERS_UPDATE: 'llm.providers.update',
  LLM_PROVIDERS_DELETE: 'llm.providers.delete',
  LLM_PROVIDERS_REPLACE_API_KEY: 'llm.providers.replaceApiKey',
  LLM_PROVIDERS_TEST: 'llm.providers.test',
  LLM_MODELS_CREATE: 'llm.models.create',
  LLM_MODELS_UPDATE: 'llm.models.update',
  LLM_MODELS_DELETE: 'llm.models.delete',
  LLM_SETTINGS_GET: 'llm.settings.get',
  LLM_SETTINGS_UPDATE: 'llm.settings.update',
  EMBEDDINGS_GENERATE: 'embeddings.generate',
  KB_DOCUMENTS_UPLOAD: 'kb.documents.upload',
  KB_DOCUMENTS_LIST: 'kb.documents.list',
  KB_DOCUMENTS_GET: 'kb.documents.get',
  KB_DOCUMENTS_DELETE: 'kb.documents.delete',
  KB_DOCUMENTS_DELETE_ALL: 'kb.documents.deleteAll',
  KB_DOCUMENTS_REPROCESS: 'kb.documents.reprocess',
  KB_DOCUMENTS_SEED_TELECOM: 'kb.documents.seedTelecom',
  KB_CONTEXT_RETRIEVE: 'kb.context.retrieve',
  CACHE_LOOKUP: 'cache.lookup',
  CACHE_STORE: 'cache.store',
  CACHE_INVALIDATE_BY_SOURCES: 'cache.invalidate.bySources',
  CACHE_INVALIDATE_BY_CATEGORY: 'cache.invalidate.byCategory',
  CACHE_INVALIDATE_UNLINKED: 'cache.invalidate.unlinked',
  CACHE_CLEAR_ALL: 'cache.clear.all',
  CACHE_SETTINGS_GET: 'cache.settings.get',
  CACHE_SETTINGS_UPDATE: 'cache.settings.update',
  CACHE_STATS_GET: 'cache.stats.get',
  BENCHMARKS_DATASET_INFO: 'benchmarks.dataset.info',
  BENCHMARKS_START: 'benchmarks.start',
  BENCHMARKS_LIST: 'benchmarks.list',
  BENCHMARKS_GET: 'benchmarks.get',
  BENCHMARKS_STREAM: 'benchmarks.stream',
  BENCHMARKS_CANCEL: 'benchmarks.cancel',
  BENCHMARKS_DELETE: 'benchmarks.delete',
  BENCHMARKS_DELETE_ALL: 'benchmarks.deleteAll',
} as const;

export type ServiceTcpPattern = (typeof SERVICE_TCP_PATTERNS)[keyof typeof SERVICE_TCP_PATTERNS];
