import { Controller, ParseUUIDPipe } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type {
  DeleteLlmModelResponseDto,
  DeleteLlmProviderResponseDto,
  LlmModelResponseDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  TestLlmProviderResponseDto,
} from '@semcache/shared-dtos';
import {
  CreateLlmModelDto,
  CreateLlmProviderDto,
  ReplaceLlmProviderApiKeyDto,
  TestLlmProviderDto,
  UpdateLlmModelDto,
  UpdateLlmProviderDto,
  UpdateLlmRoutingConfigDto,
} from '@semcache/shared-dtos/validation';
import { type AuthenticatedUser, SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import { LlmPolicy } from '../llm/policies/llm.policy';
import { LlmProvidersService } from './llm-providers.service';

@Controller()
export class LlmProvidersController {
  constructor(private readonly llmProvidersService: LlmProvidersService) {}

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST)
  async listProviders(): Promise<LlmProviderResponseDto[]> {
    return this.llmProvidersService.listProviders();
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_GET)
  async getProvider(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProvidersService.getProvider(providerId);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE)
  async createProvider(
    @Payload('body') dto: CreateLlmProviderDto,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProvidersService.createProvider(dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_UPDATE)
  async updateProvider(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('body') dto: UpdateLlmProviderDto,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProvidersService.updateProvider(providerId, dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_DELETE)
  async deleteProvider(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
  ): Promise<DeleteLlmProviderResponseDto> {
    return this.llmProvidersService.deleteProvider(providerId);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_REPLACE_API_KEY)
  async replaceProviderApiKey(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('body') dto: ReplaceLlmProviderApiKeyDto,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProvidersService.replaceProviderApiKey(providerId, dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST)
  async testProvider(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('body') dto?: TestLlmProviderDto,
  ): Promise<TestLlmProviderResponseDto> {
    return this.llmProvidersService.testProviderConnectivity(providerId, dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_MODELS_CREATE)
  async createModel(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('body') dto: CreateLlmModelDto,
  ): Promise<LlmModelResponseDto> {
    return this.llmProvidersService.createModel(providerId, dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_MODELS_UPDATE)
  async updateModel(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('modelId', ParseUUIDPipe) modelId: string,
    @Payload('body') dto: UpdateLlmModelDto,
  ): Promise<LlmModelResponseDto> {
    return this.llmProvidersService.updateModel(providerId, modelId, dto);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_MODELS_DELETE)
  async deleteModel(
    @Payload('providerId', ParseUUIDPipe) providerId: string,
    @Payload('modelId', ParseUUIDPipe) modelId: string,
  ): Promise<DeleteLlmModelResponseDto> {
    return this.llmProvidersService.deleteModel(providerId, modelId);
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET)
  async getRoutingConfig(): Promise<LlmRoutingConfigResponseDto> {
    return this.llmProvidersService.getRoutingConfig();
  }

  @Can(LlmPolicy, 'manageProviders')
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_SETTINGS_UPDATE)
  async updateRoutingConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Payload('body') dto: UpdateLlmRoutingConfigDto,
  ): Promise<LlmRoutingConfigResponseDto> {
    return this.llmProvidersService.updateRoutingConfig(dto, user.id);
  }
}
