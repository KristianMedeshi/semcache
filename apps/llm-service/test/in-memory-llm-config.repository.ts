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

export class InMemoryLlmConfigRepository {
  private readonly providers = new Map<string, LlmProviderRecord>();
  private readonly models = new Map<string, LlmModelRecord>();
  private routingConfig: LlmRoutingConfigRecord | null = null;

  async listProviders(): Promise<LlmProviderWithModels[]> {
    const allProviders = [...this.providers.values()].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.name.localeCompare(b.name),
    );
    return allProviders.map((provider) => ({
      ...provider,
      models: this.getModelsForProvider(provider.id),
    }));
  }

  async findProviderById(id: string): Promise<LlmProviderWithModels | null> {
    const provider = this.providers.get(id);
    if (!provider) {
      return null;
    }
    return {
      ...provider,
      models: this.getModelsForProvider(id),
    };
  }

  async findModelById(providerId: string, modelId: string): Promise<LlmModelRecord | null> {
    const model = this.models.get(modelId);
    if (!model || model.providerId !== providerId) {
      return null;
    }
    return model;
  }

  async findEnabledModelByIdentifier(
    modelId: string,
  ): Promise<{ provider: LlmProviderRecord; model: LlmModelRecord } | null> {
    const providers = await this.listProviders();
    for (const provider of providers) {
      if (!provider.enabled) {
        continue;
      }
      const match = provider.models.find((m) => m.enabled && m.modelId === modelId);
      if (match) {
        return { provider, model: match };
      }
    }
    return null;
  }

  async createProvider(input: CreateProviderRepoInput): Promise<LlmProviderWithModels> {
    for (const existing of this.providers.values()) {
      if (existing.name === input.name) {
        throw new ConflictException(`LLM provider "${input.name}" already exists`);
      }
    }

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
    return {
      ...provider,
      models: createdModels,
    };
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
      for (const other of this.providers.values()) {
        if (other.id !== id && other.name === patch.name) {
          throw new ConflictException(`LLM provider "${patch.name}" already exists`);
        }
      }
    }

    const updated: LlmProviderRecord = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.timeoutMs !== undefined ? { timeoutMs: patch.timeoutMs } : {}),
      updatedAt: new Date(),
    };

    this.providers.set(id, updated);
    return {
      ...updated,
      models: this.getModelsForProvider(id),
    };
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
    return {
      ...updated,
      models: this.getModelsForProvider(id),
    };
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
    if (this.routingConfig) {
      if (this.routingConfig.activeProviderId === id) {
        this.routingConfig.activeProviderId = null;
        this.routingConfig.activeModelId = null;
      }
      if (this.routingConfig.fallbackProviderId === id) {
        this.routingConfig.fallbackProviderId = null;
        this.routingConfig.fallbackModelId = null;
      }
    }
    return true;
  }

  async createModel(providerId: string, input: CreateModelRepoInput): Promise<LlmModelRecord> {
    for (const existing of this.models.values()) {
      if (existing.providerId === providerId && existing.modelId === input.modelId) {
        throw new ConflictException(`Model "${input.modelId}" already exists for this provider`);
      }
    }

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
      for (const other of this.models.values()) {
        if (
          other.providerId === providerId &&
          other.id !== modelId &&
          other.modelId === patch.modelId
        ) {
          throw new ConflictException(`Model "${patch.modelId}" already exists for this provider`);
        }
      }
    }

    const updated: LlmModelRecord = {
      ...existing,
      ...(patch.modelId !== undefined ? { modelId: patch.modelId } : {}),
      ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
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
    if (this.routingConfig) {
      if (this.routingConfig.activeModelId === modelId) {
        this.routingConfig.activeModelId = null;
      }
      if (this.routingConfig.fallbackModelId === modelId) {
        this.routingConfig.fallbackModelId = null;
      }
    }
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
      activeProvider: rc?.activeProviderId
        ? (this.providers.get(rc.activeProviderId) ?? null)
        : null,
      activeModel: rc?.activeModelId ? (this.models.get(rc.activeModelId) ?? null) : null,
      fallbackProvider: rc?.fallbackProviderId
        ? (this.providers.get(rc.fallbackProviderId) ?? null)
        : null,
      fallbackModel: rc?.fallbackModelId ? (this.models.get(rc.fallbackModelId) ?? null) : null,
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

  private getModelsForProvider(providerId: string): LlmModelRecord[] {
    return [...this.models.values()]
      .filter((m) => m.providerId === providerId)
      .sort(
        (a, b) =>
          a.createdAt.getTime() - b.createdAt.getTime() || a.modelId.localeCompare(b.modelId),
      );
  }
}
