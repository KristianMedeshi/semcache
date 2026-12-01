import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const llmProviderTypeEnum = pgEnum('llm_provider_type', [
  'openrouter',
  'gemini',
  'lmstudio',
]);

export const llmProviders = pgTable(
  'llm_providers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull().unique(),
    type: llmProviderTypeEnum('type').notNull(),
    baseUrl: varchar('base_url', { length: 500 }),
    encryptedApiKey: text('encrypted_api_key').notNull(),
    apiKeyUpdatedAt: timestamp('api_key_updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    enabled: boolean('enabled').notNull().default(true),
    timeoutMs: integer('timeout_ms').notNull().default(180_000),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('llm_providers_type_idx').on(table.type),
    index('llm_providers_enabled_idx').on(table.enabled),
  ],
);

export const llmModels = pgTable(
  'llm_models',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => llmProviders.id, { onDelete: 'cascade' }),
    modelId: varchar('model_id', { length: 160 }).notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('llm_models_provider_model_uidx').on(table.providerId, table.modelId),
    index('llm_models_provider_id_idx').on(table.providerId),
  ],
);

export const llmRoutingConfig = pgTable('llm_routing_config', {
  id: varchar('id', { length: 32 }).primaryKey(),
  activeProviderId: uuid('active_provider_id').references(() => llmProviders.id, {
    onDelete: 'set null',
  }),
  activeModelId: uuid('active_model_id').references(() => llmModels.id, {
    onDelete: 'set null',
  }),
  fallbackProviderId: uuid('fallback_provider_id').references(() => llmProviders.id, {
    onDelete: 'set null',
  }),
  fallbackModelId: uuid('fallback_model_id').references(() => llmModels.id, {
    onDelete: 'set null',
  }),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

export type LlmProviderRecord = typeof llmProviders.$inferSelect;
export type NewLlmProviderRecord = typeof llmProviders.$inferInsert;
export type LlmModelRecord = typeof llmModels.$inferSelect;
export type NewLlmModelRecord = typeof llmModels.$inferInsert;
export type LlmRoutingConfigRecord = typeof llmRoutingConfig.$inferSelect;
export type NewLlmRoutingConfigRecord = typeof llmRoutingConfig.$inferInsert;
