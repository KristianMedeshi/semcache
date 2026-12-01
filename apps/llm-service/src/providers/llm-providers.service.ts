import { AiService } from '@nestjs/ai';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateLlmModelInputDto,
  type CreateLlmProviderRequestDto,
  type DeleteLlmModelResponseDto,
  type DeleteLlmProviderResponseDto,
  LLM_PROVIDER_VALIDATION_LIMITS,
  type LlmModelResponseDto,
  type LlmProviderResponseDto,
  type LlmRoutingConfigResponseDto,
  type ReplaceLlmProviderApiKeyRequestDto,
  type TestLlmProviderRequestDto,
  type TestLlmProviderResponseDto,
  type UpdateLlmModelRequestDto,
  type UpdateLlmProviderRequestDto,
  type UpdateLlmRoutingConfigRequestDto,
} from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { DEFAULT_LM_STUDIO_API_KEY, DEFAULT_PROVIDER_MODELS } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import type { LlmModelRecord, LlmRoutingConfigRecord } from '../db/schema';
import { sanitizeProviderErrorMessage } from '../llm/llm-call-builder';
import { LlmProviderClientFactory } from '../llm/provider-client.factory';
import {
  DEFAULT_ROUTING_CONFIG_ID,
  LlmConfigRepository,
  type LlmProviderWithModels,
} from './llm-config.repository';

function toModelResponseDto(record: LlmModelRecord): LlmModelResponseDto {
  return {
    id: record.id,
    providerId: record.providerId,
    modelId: record.modelId,
    displayName: record.displayName,
    enabled: record.enabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toProviderResponseDto(record: LlmProviderWithModels): LlmProviderResponseDto {
  return {
    id: record.id,
    name: record.name,
    type: record.type as LlmProviderType,
    baseUrl: record.baseUrl,
    enabled: record.enabled,
    timeoutMs: record.timeoutMs,
    hasApiKey: record.encryptedApiKey.length > 0,
    apiKeyUpdatedAt: record.apiKeyUpdatedAt ? record.apiKeyUpdatedAt.toISOString() : null,
    models: record.models.map(toModelResponseDto),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toRoutingConfigResponseDto(
  record: LlmRoutingConfigRecord | null,
): LlmRoutingConfigResponseDto {
  if (!record) {
    const nowIso = new Date().toISOString();
    return {
      id: DEFAULT_ROUTING_CONFIG_ID,
      activeProviderId: null,
      activeModelId: null,
      fallbackProviderId: null,
      fallbackModelId: null,
      updatedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  return {
    id: record.id,
    activeProviderId: record.activeProviderId,
    activeModelId: record.activeModelId,
    fallbackProviderId: record.fallbackProviderId,
    fallbackModelId: record.fallbackModelId,
    updatedBy: record.updatedBy,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function normalizeBaseUrl(baseUrl?: string | null): string | null {
  if (baseUrl === undefined || baseUrl === null) {
    return null;
  }
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class LlmProvidersService {
  private readonly logger = new Logger(LlmProvidersService.name);

  constructor(
    private readonly repository: LlmConfigRepository,
    private readonly cryptoService: ApiKeyCryptoService,
    private readonly providerClientFactory: LlmProviderClientFactory,
    private readonly aiService: AiService,
  ) {}

  async listProviders(): Promise<LlmProviderResponseDto[]> {
    const records = await this.repository.listProviders();
    return records.map(toProviderResponseDto);
  }

  async getProvider(providerId: string): Promise<LlmProviderResponseDto> {
    const record = await this.requireProvider(providerId);
    return toProviderResponseDto(record);
  }

  async createProvider(dto: CreateLlmProviderRequestDto): Promise<LlmProviderResponseDto> {
    const rawApiKey =
      dto.apiKey?.trim() ||
      (dto.type === LlmProviderType.LM_STUDIO ? DEFAULT_LM_STUDIO_API_KEY : '');
    if (rawApiKey.length === 0) {
      throw new BadRequestException('API key is required for this provider type');
    }

    const encryptedApiKey = this.cryptoService.encrypt(rawApiKey);
    const created = await this.repository.createProvider({
      name: dto.name.trim(),
      type: dto.type,
      baseUrl: normalizeBaseUrl(dto.baseUrl),
      encryptedApiKey,
      enabled: dto.enabled ?? true,
      timeoutMs: dto.timeoutMs ?? LLM_PROVIDER_VALIDATION_LIMITS.DEFAULT_TIMEOUT_MS,
      models: dto.models?.map((m) => ({
        modelId: m.modelId.trim(),
        displayName: (m.displayName?.trim() || m.modelId).trim(),
        enabled: m.enabled ?? true,
      })),
    });

    return toProviderResponseDto(created);
  }

  async updateProvider(
    providerId: string,
    dto: UpdateLlmProviderRequestDto,
  ): Promise<LlmProviderResponseDto> {
    await this.requireProvider(providerId);

    if (dto.enabled === false) {
      const routing = await this.repository.getRoutingConfig();
      if (routing?.activeProviderId === providerId) {
        throw new ConflictException(
          'Cannot disable the active LLM provider. Switch the active provider first.',
        );
      }
      if (routing?.fallbackProviderId === providerId) {
        await this.repository.clearFallbackIfMatches({ providerId });
      }
    }

    const updated = await this.repository.updateProvider(providerId, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.baseUrl !== undefined ? { baseUrl: normalizeBaseUrl(dto.baseUrl) } : {}),
      ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
      ...(dto.timeoutMs !== undefined ? { timeoutMs: dto.timeoutMs } : {}),
    });

    if (!updated) {
      throw new NotFoundException(`LLM provider "${providerId}" not found`);
    }

    return toProviderResponseDto(updated);
  }

  async deleteProvider(providerId: string): Promise<DeleteLlmProviderResponseDto> {
    await this.requireProvider(providerId);

    const routing = await this.repository.getRoutingConfig();
    if (routing?.activeProviderId === providerId) {
      throw new ConflictException(
        'Cannot remove the active LLM provider. Switch the active provider first.',
      );
    }
    if (routing?.fallbackProviderId === providerId) {
      await this.repository.clearFallbackIfMatches({ providerId });
    }

    const deleted = await this.repository.deleteProvider(providerId);
    if (!deleted) {
      throw new NotFoundException(`LLM provider "${providerId}" not found`);
    }

    return { id: providerId, deleted: true };
  }

  async replaceProviderApiKey(
    providerId: string,
    dto: ReplaceLlmProviderApiKeyRequestDto,
  ): Promise<LlmProviderResponseDto> {
    await this.requireProvider(providerId);
    const encryptedApiKey = this.cryptoService.encrypt(dto.apiKey);
    const updated = await this.repository.replaceProviderApiKey(providerId, encryptedApiKey);
    if (!updated) {
      throw new NotFoundException(`LLM provider "${providerId}" not found`);
    }
    return toProviderResponseDto(updated);
  }

  async createModel(providerId: string, dto: CreateLlmModelInputDto): Promise<LlmModelResponseDto> {
    await this.requireProvider(providerId);
    const modelId = dto.modelId.trim();
    const created = await this.repository.createModel(providerId, {
      modelId,
      displayName: (dto.displayName?.trim() || modelId).trim(),
      enabled: dto.enabled ?? true,
    });
    return toModelResponseDto(created);
  }

  async updateModel(
    providerId: string,
    modelId: string,
    dto: UpdateLlmModelRequestDto,
  ): Promise<LlmModelResponseDto> {
    await this.requireModel(providerId, modelId);

    if (dto.enabled === false) {
      const routing = await this.repository.getRoutingConfig();
      if (routing?.activeModelId === modelId) {
        throw new ConflictException(
          'Cannot disable the active LLM model. Switch the active model first.',
        );
      }
      if (routing?.fallbackModelId === modelId) {
        await this.repository.clearFallbackIfMatches({ modelId });
      }
    }

    const updated = await this.repository.updateModel(providerId, modelId, {
      ...(dto.modelId !== undefined ? { modelId: dto.modelId.trim() } : {}),
      ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
      ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
    });

    if (!updated) {
      throw new NotFoundException(`LLM model "${modelId}" not found`);
    }

    return toModelResponseDto(updated);
  }

  async deleteModel(providerId: string, modelId: string): Promise<DeleteLlmModelResponseDto> {
    await this.requireModel(providerId, modelId);

    const routing = await this.repository.getRoutingConfig();
    if (routing?.activeModelId === modelId) {
      throw new ConflictException(
        'Cannot remove the active LLM model. Switch the active model first.',
      );
    }
    if (routing?.fallbackModelId === modelId) {
      await this.repository.clearFallbackIfMatches({ modelId });
    }

    const deleted = await this.repository.deleteModel(providerId, modelId);
    if (!deleted) {
      throw new NotFoundException(`LLM model "${modelId}" not found`);
    }

    return { id: modelId, providerId, deleted: true };
  }

  async getRoutingConfig(): Promise<LlmRoutingConfigResponseDto> {
    const config = await this.repository.getRoutingConfig();
    return toRoutingConfigResponseDto(config);
  }

  async updateRoutingConfig(
    dto: UpdateLlmRoutingConfigRequestDto,
    updatedBy: string | null,
  ): Promise<LlmRoutingConfigResponseDto> {
    await this.validateRoutingTarget(dto.activeProviderId, dto.activeModelId, 'active');

    const hasFallbackProvider = Boolean(dto.fallbackProviderId);
    const hasFallbackModel = Boolean(dto.fallbackModelId);
    if (hasFallbackProvider !== hasFallbackModel) {
      throw new BadRequestException(
        'Both fallbackProviderId and fallbackModelId must be provided together, or both omitted/null',
      );
    }

    let fallbackProviderId: string | null = null;
    let fallbackModelId: string | null = null;
    if (dto.fallbackProviderId && dto.fallbackModelId) {
      if (
        dto.fallbackProviderId === dto.activeProviderId &&
        dto.fallbackModelId === dto.activeModelId
      ) {
        throw new BadRequestException(
          'Fallback provider and model must differ from the active target',
        );
      }
      await this.validateRoutingTarget(dto.fallbackProviderId, dto.fallbackModelId, 'fallback');
      fallbackProviderId = dto.fallbackProviderId;
      fallbackModelId = dto.fallbackModelId;
    }

    const updated = await this.repository.upsertRoutingConfig({
      activeProviderId: dto.activeProviderId,
      activeModelId: dto.activeModelId,
      fallbackProviderId,
      fallbackModelId,
      updatedBy,
    });

    return toRoutingConfigResponseDto(updated);
  }

  async testProviderConnectivity(
    providerId: string,
    dto?: TestLlmProviderRequestDto,
  ): Promise<TestLlmProviderResponseDto> {
    const provider = await this.requireProvider(providerId);
    if (!provider.encryptedApiKey) {
      throw new BadRequestException('Provider does not have a stored API key');
    }

    const providerType = provider.type as LlmProviderType;
    const defaultModel = DEFAULT_PROVIDER_MODELS[providerType];
    const targetModelId =
      dto?.modelId?.trim() ||
      provider.models.find((m) => m.enabled)?.modelId ||
      provider.models[0]?.modelId ||
      defaultModel;

    const apiKey = this.cryptoService.decrypt(provider.encryptedApiKey);
    const languageModel = this.providerClientFactory.createLanguageModel({
      type: providerType,
      apiKey,
      baseUrl: provider.baseUrl,
      modelId: targetModelId,
    });

    const startedAt = performance.now();
    try {
      await this.aiService.generateText({
        model: languageModel,
        fallback: false,
        retry: false,
        timeout: Math.min(provider.timeoutMs, 15_000),
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        maxOutputTokens: 16,
        temperature: 0,
      });

      return {
        ok: true,
        providerId: provider.id,
        providerType,
        modelId: targetModelId,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        message: 'Connection succeeded',
      };
    } catch (error) {
      const sanitizedMessage = sanitizeProviderErrorMessage(error, [apiKey]);
      this.logger.warn(
        JSON.stringify({
          event: 'llm.provider.connectivity_test_failed',
          providerId: provider.id,
          providerType,
          modelId: targetModelId,
          error: sanitizedMessage,
        }),
      );

      return {
        ok: false,
        providerId: provider.id,
        providerType,
        modelId: targetModelId,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        message: sanitizedMessage,
      };
    }
  }

  private async requireProvider(providerId: string): Promise<LlmProviderWithModels> {
    const provider = await this.repository.findProviderById(providerId);
    if (!provider) {
      throw new NotFoundException(`LLM provider "${providerId}" not found`);
    }
    return provider;
  }

  private async requireModel(providerId: string, modelId: string): Promise<LlmModelRecord> {
    await this.requireProvider(providerId);
    const model = await this.repository.findModelById(providerId, modelId);
    if (!model) {
      throw new NotFoundException(`LLM model "${modelId}" not found for provider "${providerId}"`);
    }
    return model;
  }

  private async validateRoutingTarget(
    providerId: string,
    modelId: string,
    role: 'active' | 'fallback',
  ): Promise<void> {
    const provider = await this.repository.findProviderById(providerId);
    if (!provider) {
      throw new NotFoundException(`Target ${role} LLM provider "${providerId}" not found`);
    }
    if (!provider.enabled) {
      throw new BadRequestException(`Target ${role} LLM provider "${provider.name}" is disabled`);
    }
    if (!provider.encryptedApiKey) {
      throw new BadRequestException(
        `Target ${role} LLM provider "${provider.name}" has no stored API key`,
      );
    }

    const model = provider.models.find((m) => m.id === modelId);
    if (!model) {
      throw new NotFoundException(
        `Target ${role} LLM model "${modelId}" not found on provider "${provider.name}"`,
      );
    }
    if (!model.enabled) {
      throw new BadRequestException(`Target ${role} LLM model "${model.modelId}" is disabled`);
    }
  }
}
