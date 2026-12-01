import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { LlmModelRecord, LlmProviderRecord, LlmRoutingConfigRecord } from '../src/db/schema';
import {
  type CreateModelRepoInput,
  type CreateProviderRepoInput,
  DEFAULT_ROUTING_CONFIG_ID,
  type LlmProviderWithModels,
  type LlmRuntimeResolutionSnapshot,
  type SeedInitialProviderRepoInput,
  type SeedInitialProviderRepoResult,
  type UpdateModelRepoPatch,
  type UpdateProviderRepoPatch,
  type UpsertRoutingConfigRepoInput,
} from '../src/providers/llm-config.repository';
import { pickDefined } from '../src/providers/llm-providers.mappers';

export class InMemoryLlmConfigRepository {
  private readonly providers = new Map<string, LlmProviderRecord>();
  private readonly models = new Map<string, LlmModelRecord>();
  private routingConfig: LlmRoutingConfigRecord | null = null;

  async listProviders(): Promise<LlmProviderWithModels[]> {
    const allProviders = [...this.providers.values()].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.name.localeCompare(b.name),
    );
    return allProviders.map((provider) => this.withModels(provider));
  }

  async findProviderById(id: string): Promise<LlmProviderWithModels | null> {
    const provider = this.providers.get(id);
    return provider ? this.withModels(provider) : null;
  }

  async findModelById(providerId: string, modelId: string): Promise<LlmModelRecord | null> {
    const model = this.models.get(modelId);
    return model && model.providerId === providerId ? model : null;
  }

  async findEnabledModelByIdentifier(
    modelId: string,
  ): Promise<{ provider: LlmProviderRecord; model: LlmModelRecord } | null> {
    const providers = await this.listProviders();
    for (const provider of providers) {
      const match = provider.enabled
        ? provider.models.find((m) => m.enabled && m.modelId === modelId)
        : undefined;
      if (match) {
        return { provider, model: match };
      }
    }
    return null;
  }

  async createProvider(input: CreateProviderRepoInput): Promise<LlmProviderWithModels> {
    this.assertUniqueProviderName(input.name);

    const now = new Date();
    const provider: LlmProviderRecord = {
      id: randomUUID(),
      name: input.name,
      type: input.type,
      baseUrl: input.baseUrl,
      encryptedApiKey: input.encryptedApiKey,
      apiKeyUpdatedAt: now,
      enabled: input.enabled,
      timeoutMs: input.timeoutMs,
      createdAt: now,
      updatedAt: now,
    };

    const createdModels: LlmModelRecord[] = [];
    const seenModelIds = new Set<string>();
    for (const m of input.models ?? []) {
      if (seenModelIds.has(m.modelId)) {
        throw new ConflictException(`Duplicate model "${m.modelId}"`);
      }
      seenModelIds.add(m.modelId);
      const model: LlmModelRecord = {
        id: randomUUID(),
        providerId: provider.id,
        modelId: m.modelId,
        displayName: m.displayName,
        enabled: m.enabled,
        createdAt: now,
        updatedAt: now,
      };
      this.models.set(model.id, model);
      createdModels.push(model);
    }

    this.providers.set(provider.id, provider);
    return { ...provider, models: createdModels };
  }

  async updateProvider(
    id: string,
    patch: UpdateProviderRepoPatch,
  ): Promise<LlmProviderWithModels | null> {
    const existing = this.providers.get(id);
    if (!existing) {
      return null;
    }

    if (patch.name !== undefined && patch.name !== existing.name) {
      this.assertUniqueProviderName(patch.name, id);
    }

    const updated: LlmProviderRecord = {
      ...existing,
      ...pickDefined(patch),
      updatedAt: new Date(),
    };

    this.providers.set(id, updated);
    return this.withModels(updated);
  }

  async replaceProviderApiKey(
    id: string,
    encryptedApiKey: string,
  ): Promise<LlmProviderWithModels | null> {
    const existing = this.providers.get(id);
    if (!existing) {
      return null;
    }

    const now = new Date();
    const updated: LlmProviderRecord = {
      ...existing,
      encryptedApiKey,
      apiKeyUpdatedAt: now,
      updatedAt: now,
    };
    this.providers.set(id, updated);
    return this.withModels(updated);
  }

  async deleteProvider(id: string): Promise<boolean> {
    if (!this.providers.has(id)) {
      return false;
    }
    this.providers.delete(id);
    for (const [modelId, model] of this.models.entries()) {
      if (model.providerId === id) {
        this.models.delete(modelId);
      }
    }
    this.clearRoutingForDeleted({ providerId: id });
    return true;
  }

  async createModel(providerId: string, input: CreateModelRepoInput): Promise<LlmModelRecord> {
    this.assertUniqueModelId(providerId, input.modelId);

    const now = new Date();
    const model: LlmModelRecord = {
      id: randomUUID(),
      providerId,
      modelId: input.modelId,
      displayName: input.displayName,
      enabled: input.enabled,
      createdAt: now,
      updatedAt: now,
    };
    this.models.set(model.id, model);
    return model;
  }

  async updateModel(
    providerId: string,
    modelId: string,
    patch: UpdateModelRepoPatch,
  ): Promise<LlmModelRecord | null> {
    const existing = await this.findModelById(providerId, modelId);
    if (!existing) {
      return null;
    }

    if (patch.modelId !== undefined && patch.modelId !== existing.modelId) {
      this.assertUniqueModelId(providerId, patch.modelId, modelId);
    }

    const updated: LlmModelRecord = {
      ...existing,
      ...pickDefined(patch),
      updatedAt: new Date(),
    };
    this.models.set(modelId, updated);
    return updated;
  }

  async deleteModel(providerId: string, modelId: string): Promise<boolean> {
    const existing = await this.findModelById(providerId, modelId);
    if (!existing) {
      return false;
    }
    this.models.delete(modelId);
    this.clearRoutingForDeleted({ modelId });
    return true;
  }

  async getRoutingConfig(): Promise<LlmRoutingConfigRecord | null> {
    return this.routingConfig;
  }

  async upsertRoutingConfig(input: UpsertRoutingConfigRepoInput): Promise<LlmRoutingConfigRecord> {
    const now = new Date();
    this.routingConfig = {
      id: DEFAULT_ROUTING_CONFIG_ID,
      activeProviderId: input.activeProviderId,
      activeModelId: input.activeModelId,
      fallbackProviderId: input.fallbackProviderId,
      fallbackModelId: input.fallbackModelId,
      updatedBy: input.updatedBy,
      createdAt: this.routingConfig?.createdAt ?? now,
      updatedAt: now,
    };
    return this.routingConfig;
  }

  async clearFallbackIfMatches(target: { providerId?: string; modelId?: string }): Promise<void> {
    if (!this.routingConfig) {
      return;
    }
    const matchesProvider =
      target.providerId !== undefined &&
      this.routingConfig.fallbackProviderId === target.providerId;
    const matchesModel =
      target.modelId !== undefined && this.routingConfig.fallbackModelId === target.modelId;

    if (matchesProvider || matchesModel) {
      this.routingConfig = {
        ...this.routingConfig,
        fallbackProviderId: null,
        fallbackModelId: null,
        updatedAt: new Date(),
      };
    }
  }

  async getRuntimeResolutionSnapshot(): Promise<LlmRuntimeResolutionSnapshot> {
    if (this.providers.size === 0) {
      return {
        hasAnyProvider: false,
        routingConfig: null,
        activeProvider: null,
        activeModel: null,
        fallbackProvider: null,
        fallbackModel: null,
      };
    }

    const rc = this.routingConfig;
    return {
      hasAnyProvider: true,
      routingConfig: rc,
      activeProvider: this.lookupById(this.providers, rc?.activeProviderId),
      activeModel: this.lookupById(this.models, rc?.activeModelId),
      fallbackProvider: this.lookupById(this.providers, rc?.fallbackProviderId),
      fallbackModel: this.lookupById(this.models, rc?.fallbackModelId),
    };
  }

  async seedInitialProvider(
    input: SeedInitialProviderRepoInput,
  ): Promise<SeedInitialProviderRepoResult> {
    if (this.providers.size > 0) {
      return { seeded: false };
    }

    const created = await this.createProvider({
      name: input.name,
      type: input.type,
      baseUrl: input.baseUrl,
      encryptedApiKey: input.encryptedApiKey,
      enabled: true,
      timeoutMs: input.timeoutMs,
      models: [
        {
          modelId: input.modelId,
          displayName: input.displayName,
          enabled: true,
        },
      ],
    });

    const routingConfig = await this.upsertRoutingConfig({
      activeProviderId: created.id,
      activeModelId: created.models[0].id,
      fallbackProviderId: null,
      fallbackModelId: null,
      updatedBy: null,
    });

    return {
      seeded: true,
      provider: created,
      routingConfig,
    };
  }

  private lookupById<T>(map: Map<string, T>, id?: string | null): T | null {
    return id ? (map.get(id) ?? null) : null;
  }

  private clearRoutingForDeleted(target: { providerId?: string; modelId?: string }): void {
    if (!this.routingConfig) {
      return;
    }
    if (target.providerId) {
      if (this.routingConfig.activeProviderId === target.providerId) {
        this.routingConfig.activeProviderId = null;
        this.routingConfig.activeModelId = null;
      }
      if (this.routingConfig.fallbackProviderId === target.providerId) {
        this.routingConfig.fallbackProviderId = null;
        this.routingConfig.fallbackModelId = null;
      }
      return;
    }
    if (target.modelId) {
      if (this.routingConfig.activeModelId === target.modelId) {
        this.routingConfig.activeModelId = null;
      }
      if (this.routingConfig.fallbackModelId === target.modelId) {
        this.routingConfig.fallbackModelId = null;
      }
    }
  }

  private assertUniqueProviderName(name: string, excludeId?: string): void {
    for (const other of this.providers.values()) {
      if (other.id !== excludeId && other.name === name) {
        throw new ConflictException(`LLM provider "${name}" already exists`);
      }
    }
  }

  private assertUniqueModelId(providerId: string, modelId: string, excludeId?: string): void {
    for (const other of this.models.values()) {
      if (other.providerId === providerId && other.id !== excludeId && other.modelId === modelId) {
        throw new ConflictException(`Model "${modelId}" already exists for this provider`);
      }
    }
  }

  private withModels(provider: LlmProviderRecord): LlmProviderWithModels {
    const models = [...this.models.values()]
      .filter((m) => m.providerId === provider.id)
      .sort(
        (a, b) =>
          a.createdAt.getTime() - b.createdAt.getTime() || a.modelId.localeCompare(b.modelId),
      );
    return { ...provider, models };
  }
}
