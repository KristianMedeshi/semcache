import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { LlmProviderType } from '@semcache/shared-types';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { isPgUniqueViolation } from '@semcache/shared-config';
import { LLM_DRIZZLE, type LlmDatabase } from '../db/database.module';
import {
  type LlmModelRecord,
  type LlmProviderRecord,
  type LlmRoutingConfigRecord,
  llmModels,
  llmProviders,
  llmRoutingConfig,
} from '../db/schema';

export const DEFAULT_ROUTING_CONFIG_ID = 'default';

export interface LlmProviderWithModels extends LlmProviderRecord {
  models: LlmModelRecord[];
}

export interface LlmRuntimeResolutionSnapshot {
  hasAnyProvider: boolean;
  routingConfig: LlmRoutingConfigRecord | null;
  activeProvider: LlmProviderRecord | null;
  activeModel: LlmModelRecord | null;
  fallbackProvider: LlmProviderRecord | null;
  fallbackModel: LlmModelRecord | null;
}

export interface CreateProviderRepoInput {
  name: string;
  type: LlmProviderType;
  baseUrl: string | null;
  encryptedApiKey: string;
  enabled: boolean;
  timeoutMs: number;
  models?: Array<{
    modelId: string;
    displayName: string;
    enabled: boolean;
  }>;
}

export interface UpdateProviderRepoPatch {
  name?: string;
  baseUrl?: string | null;
  enabled?: boolean;
  timeoutMs?: number;
}

export interface CreateModelRepoInput {
  modelId: string;
  displayName: string;
  enabled: boolean;
}

export interface UpdateModelRepoPatch {
  modelId?: string;
  displayName?: string;
  enabled?: boolean;
}

export interface UpsertRoutingConfigRepoInput {
  activeProviderId: string | null;
  activeModelId: string | null;
  fallbackProviderId: string | null;
  fallbackModelId: string | null;
  updatedBy: string | null;
}

export interface SeedInitialProviderRepoInput {
  name: string;
  type: LlmProviderType;
  baseUrl: string | null;
  encryptedApiKey: string;
  timeoutMs: number;
  modelId: string;
  displayName: string;
}

export interface SeedInitialProviderRepoResult {
  seeded: boolean;
  provider?: LlmProviderWithModels;
  routingConfig?: LlmRoutingConfigRecord;
}

@Injectable()
export class LlmConfigRepository {
  constructor(@Inject(LLM_DRIZZLE) private readonly db: LlmDatabase) {}

  async listProviders(): Promise<LlmProviderWithModels[]> {
    const providers = await this.db
      .select()
      .from(llmProviders)
      .orderBy(asc(llmProviders.createdAt), asc(llmProviders.name));

    if (providers.length === 0) {
      return [];
    }

    const providerIds = providers.map((p) => p.id);
    const models = await this.db
      .select()
      .from(llmModels)
      .where(inArray(llmModels.providerId, providerIds))
      .orderBy(asc(llmModels.createdAt), asc(llmModels.modelId));

    const modelsByProvider = new Map<string, LlmModelRecord[]>();
    for (const model of models) {
      const list = modelsByProvider.get(model.providerId) ?? [];
      list.push(model);
      modelsByProvider.set(model.providerId, list);
    }

    return providers.map((provider) => ({
      ...provider,
      models: modelsByProvider.get(provider.id) ?? [],
    }));
  }

  async findProviderById(id: string): Promise<LlmProviderWithModels | null> {
    const [provider] = await this.db.select().from(llmProviders).where(eq(llmProviders.id, id));
    if (!provider) {
      return null;
    }

    const models = await this.db
      .select()
      .from(llmModels)
      .where(eq(llmModels.providerId, id))
      .orderBy(asc(llmModels.createdAt), asc(llmModels.modelId));

    return {
      ...provider,
      models,
    };
  }

  async findModelById(providerId: string, modelId: string): Promise<LlmModelRecord | null> {
    const [model] = await this.db
      .select()
      .from(llmModels)
      .where(and(eq(llmModels.id, modelId), eq(llmModels.providerId, providerId)));
    return model ?? null;
  }

  async findEnabledModelByIdentifier(
    modelId: string,
  ): Promise<{ provider: LlmProviderRecord; model: LlmModelRecord } | null> {
    const rows = await this.db
      .select({
        provider: llmProviders,
        model: llmModels,
      })
      .from(llmModels)
      .innerJoin(llmProviders, eq(llmModels.providerId, llmProviders.id))
      .where(
        and(
          eq(llmModels.modelId, modelId),
          eq(llmModels.enabled, true),
          eq(llmProviders.enabled, true),
        ),
      )
      .orderBy(asc(llmProviders.createdAt), asc(llmModels.createdAt))
      .limit(1);

    return rows[0] ?? null;
  }

  async createProvider(input: CreateProviderRepoInput): Promise<LlmProviderWithModels> {
    try {
      return await this.db.transaction(async (tx) => {
        const now = new Date();
        const [provider] = await tx
          .insert(llmProviders)
          .values({
            name: input.name,
            type: input.type,
            baseUrl: input.baseUrl,
            encryptedApiKey: input.encryptedApiKey,
            apiKeyUpdatedAt: now,
            enabled: input.enabled,
            timeoutMs: input.timeoutMs,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        const createdModels: LlmModelRecord[] = [];
        if (input.models && input.models.length > 0) {
          const inserted = await tx
            .insert(llmModels)
            .values(
              input.models.map((m) => ({
                providerId: provider.id,
                modelId: m.modelId,
                displayName: m.displayName,
                enabled: m.enabled,
                createdAt: now,
                updatedAt: now,
              })),
            )
            .returning();
          createdModels.push(...inserted);
        }

        return {
          ...provider,
          models: createdModels,
        };
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(
          `LLM provider "${input.name}" or duplicate model already exists`,
        );
      }
      throw error;
    }
  }

  async updateProvider(
    id: string,
    patch: UpdateProviderRepoPatch,
  ): Promise<LlmProviderWithModels | null> {
    try {
      const [updated] = await this.db
        .update(llmProviders)
        .set({
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.timeoutMs !== undefined ? { timeoutMs: patch.timeoutMs } : {}),
          updatedAt: new Date(),
        })
        .where(eq(llmProviders.id, id))
        .returning();

      if (!updated) {
        return null;
      }

      const models = await this.db
        .select()
        .from(llmModels)
        .where(eq(llmModels.providerId, id))
        .orderBy(asc(llmModels.createdAt), asc(llmModels.modelId));

      return {
        ...updated,
        models,
      };
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(`LLM provider "${patch.name}" already exists`);
      }
      throw error;
    }
  }

  async replaceProviderApiKey(
    id: string,
    encryptedApiKey: string,
  ): Promise<LlmProviderWithModels | null> {
    const now = new Date();
    const [updated] = await this.db
      .update(llmProviders)
      .set({
        encryptedApiKey,
        apiKeyUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(llmProviders.id, id))
      .returning();

    if (!updated) {
      return null;
    }

    const models = await this.db
      .select()
      .from(llmModels)
      .where(eq(llmModels.providerId, id))
      .orderBy(asc(llmModels.createdAt), asc(llmModels.modelId));

    return {
      ...updated,
      models,
    };
  }

  async deleteProvider(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(llmProviders)
      .where(eq(llmProviders.id, id))
      .returning({ id: llmProviders.id });
    return deleted.length > 0;
  }

  async createModel(providerId: string, input: CreateModelRepoInput): Promise<LlmModelRecord> {
    try {
      const now = new Date();
      const [created] = await this.db
        .insert(llmModels)
        .values({
          providerId,
          modelId: input.modelId,
          displayName: input.displayName,
          enabled: input.enabled,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return created;
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(`Model "${input.modelId}" already exists for this provider`);
      }
      throw error;
    }
  }

  async updateModel(
    providerId: string,
    modelId: string,
    patch: UpdateModelRepoPatch,
  ): Promise<LlmModelRecord | null> {
    try {
      const [updated] = await this.db
        .update(llmModels)
        .set({
          ...(patch.modelId !== undefined ? { modelId: patch.modelId } : {}),
          ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(llmModels.id, modelId), eq(llmModels.providerId, providerId)))
        .returning();
      return updated ?? null;
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(`Model "${patch.modelId}" already exists for this provider`);
      }
      throw error;
    }
  }

  async deleteModel(providerId: string, modelId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(llmModels)
      .where(and(eq(llmModels.id, modelId), eq(llmModels.providerId, providerId)))
      .returning({ id: llmModels.id });
    return deleted.length > 0;
  }

  async getRoutingConfig(): Promise<LlmRoutingConfigRecord | null> {
    const [row] = await this.db
      .select()
      .from(llmRoutingConfig)
      .where(eq(llmRoutingConfig.id, DEFAULT_ROUTING_CONFIG_ID));
    return row ?? null;
  }

  async upsertRoutingConfig(input: UpsertRoutingConfigRepoInput): Promise<LlmRoutingConfigRecord> {
    const now = new Date();
    const [row] = await this.db
      .insert(llmRoutingConfig)
      .values({
        id: DEFAULT_ROUTING_CONFIG_ID,
        activeProviderId: input.activeProviderId,
        activeModelId: input.activeModelId,
        fallbackProviderId: input.fallbackProviderId,
        fallbackModelId: input.fallbackModelId,
        updatedBy: input.updatedBy,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: llmRoutingConfig.id,
        set: {
          activeProviderId: input.activeProviderId,
          activeModelId: input.activeModelId,
          fallbackProviderId: input.fallbackProviderId,
          fallbackModelId: input.fallbackModelId,
          updatedBy: input.updatedBy,
          updatedAt: now,
        },
      })
      .returning();

    return row;
  }

  async clearFallbackIfMatches(target: { providerId?: string; modelId?: string }): Promise<void> {
    const current = await this.getRoutingConfig();
    if (!current) {
      return;
    }

    const matchesProvider =
      target.providerId !== undefined && current.fallbackProviderId === target.providerId;
    const matchesModel = target.modelId !== undefined && current.fallbackModelId === target.modelId;

    if (!matchesProvider && !matchesModel) {
      return;
    }

    await this.db
      .update(llmRoutingConfig)
      .set({
        fallbackProviderId: null,
        fallbackModelId: null,
        updatedAt: new Date(),
      })
      .where(eq(llmRoutingConfig.id, DEFAULT_ROUTING_CONFIG_ID));
  }

  async getRuntimeResolutionSnapshot(): Promise<LlmRuntimeResolutionSnapshot> {
    const [anyProvider] = await this.db.select({ id: llmProviders.id }).from(llmProviders).limit(1);

    if (!anyProvider) {
      return {
        hasAnyProvider: false,
        routingConfig: null,
        activeProvider: null,
        activeModel: null,
        fallbackProvider: null,
        fallbackModel: null,
      };
    }

    const routingConfig = await this.getRoutingConfig();
    if (!routingConfig) {
      return {
        hasAnyProvider: true,
        routingConfig: null,
        activeProvider: null,
        activeModel: null,
        fallbackProvider: null,
        fallbackModel: null,
      };
    }

    const providerIds = [routingConfig.activeProviderId, routingConfig.fallbackProviderId].filter(
      (id): id is string => Boolean(id),
    );
    const modelIds = [routingConfig.activeModelId, routingConfig.fallbackModelId].filter(
      (id): id is string => Boolean(id),
    );

    const [providers, models] = await Promise.all([
      providerIds.length > 0
        ? this.db.select().from(llmProviders).where(inArray(llmProviders.id, providerIds))
        : Promise.resolve([]),
      modelIds.length > 0
        ? this.db.select().from(llmModels).where(inArray(llmModels.id, modelIds))
        : Promise.resolve([]),
    ]);

    const providerMap = new Map(providers.map((p) => [p.id, p]));
    const modelMap = new Map(models.map((m) => [m.id, m]));

    return {
      hasAnyProvider: true,
      routingConfig,
      activeProvider: routingConfig.activeProviderId
        ? (providerMap.get(routingConfig.activeProviderId) ?? null)
        : null,
      activeModel: routingConfig.activeModelId
        ? (modelMap.get(routingConfig.activeModelId) ?? null)
        : null,
      fallbackProvider: routingConfig.fallbackProviderId
        ? (providerMap.get(routingConfig.fallbackProviderId) ?? null)
        : null,
      fallbackModel: routingConfig.fallbackModelId
        ? (modelMap.get(routingConfig.fallbackModelId) ?? null)
        : null,
    };
  }

  async seedInitialProvider(
    input: SeedInitialProviderRepoInput,
  ): Promise<SeedInitialProviderRepoResult> {
    return this.db.transaction(async (tx) => {
      const existing = await tx.select({ id: llmProviders.id }).from(llmProviders).limit(1);
      if (existing.length > 0) {
        return { seeded: false };
      }

      const now = new Date();
      const [provider] = await tx
        .insert(llmProviders)
        .values({
          name: input.name,
          type: input.type,
          baseUrl: input.baseUrl,
          encryptedApiKey: input.encryptedApiKey,
          apiKeyUpdatedAt: now,
          enabled: true,
          timeoutMs: input.timeoutMs,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [model] = await tx
        .insert(llmModels)
        .values({
          providerId: provider.id,
          modelId: input.modelId,
          displayName: input.displayName,
          enabled: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [routingConfig] = await tx
        .insert(llmRoutingConfig)
        .values({
          id: DEFAULT_ROUTING_CONFIG_ID,
          activeProviderId: provider.id,
          activeModelId: model.id,
          fallbackProviderId: null,
          fallbackModelId: null,
          updatedBy: null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: llmRoutingConfig.id,
          set: {
            activeProviderId: provider.id,
            activeModelId: model.id,
            fallbackProviderId: null,
            fallbackModelId: null,
            updatedAt: now,
          },
        })
        .returning();

      return {
        seeded: true,
        provider: {
          ...provider,
          models: [model],
        },
        routingConfig,
      };
    });
  }
}
