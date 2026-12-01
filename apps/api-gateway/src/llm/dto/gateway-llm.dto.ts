import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LLM_PROVIDER_VALIDATION_LIMITS,
  type LlmModelResponseDto,
  type LlmProviderResponseDto,
  type LlmRoutingConfigResponseDto,
  type TestLlmProviderResponseDto,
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
import { LlmProviderType } from '@semcache/shared-types';

export class GatewayCreateLlmModelDto extends CreateLlmModelDto {
  @ApiProperty({
    example: 'openrouter/free',
    maxLength: LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH,
  })
  declare modelId: string;

  @ApiPropertyOptional({ example: 'OpenRouter Free' })
  declare displayName?: string;

  @ApiPropertyOptional({ default: true })
  declare enabled?: boolean;
}

export class GatewayUpdateLlmModelDto extends UpdateLlmModelDto {
  @ApiPropertyOptional({ example: 'gemini-2.5-flash' })
  declare modelId?: string;

  @ApiPropertyOptional({ example: 'Gemini 2.5 Flash' })
  declare displayName?: string;

  @ApiPropertyOptional({ default: true })
  declare enabled?: boolean;
}

export class GatewayCreateLlmProviderDto extends CreateLlmProviderDto {
  @ApiProperty({ example: 'Google Gemini' })
  declare name: string;

  @ApiProperty({ enum: LlmProviderType, example: LlmProviderType.GEMINI })
  declare type: LlmProviderType;

  @ApiPropertyOptional({
    nullable: true,
    example: 'https://generativelanguage.googleapis.com/v1beta',
  })
  declare baseUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Write-only API key encrypted at rest using AES-256-GCM (optional for LM Studio)',
  })
  declare apiKey?: string;

  @ApiPropertyOptional({ default: true })
  declare enabled?: boolean;

  @ApiPropertyOptional({
    minimum: LLM_PROVIDER_VALIDATION_LIMITS.MIN_TIMEOUT_MS,
    maximum: LLM_PROVIDER_VALIDATION_LIMITS.MAX_TIMEOUT_MS,
    default: LLM_PROVIDER_VALIDATION_LIMITS.DEFAULT_TIMEOUT_MS,
  })
  declare timeoutMs?: number;

  @ApiPropertyOptional({ type: [GatewayCreateLlmModelDto] })
  declare models?: GatewayCreateLlmModelDto[];
}

export class GatewayUpdateLlmProviderDto extends UpdateLlmProviderDto {
  @ApiPropertyOptional({ example: 'Primary OpenRouter' })
  declare name?: string;

  @ApiPropertyOptional({ nullable: true, example: 'https://openrouter.ai/api/v1' })
  declare baseUrl?: string | null;

  @ApiPropertyOptional()
  declare enabled?: boolean;

  @ApiPropertyOptional({
    minimum: LLM_PROVIDER_VALIDATION_LIMITS.MIN_TIMEOUT_MS,
    maximum: LLM_PROVIDER_VALIDATION_LIMITS.MAX_TIMEOUT_MS,
  })
  declare timeoutMs?: number;
}

export class GatewayReplaceLlmProviderApiKeyDto extends ReplaceLlmProviderApiKeyDto {
  @ApiProperty({ description: 'Replacement API key encrypted at rest using AES-256-GCM' })
  declare apiKey: string;
}

export class GatewayTestLlmProviderDto extends TestLlmProviderDto {
  @ApiPropertyOptional({ example: 'gemini-2.5-flash' })
  declare modelId?: string;
}

export class GatewayUpdateLlmRoutingConfigDto extends UpdateLlmRoutingConfigDto {
  @ApiProperty({ format: 'uuid' })
  declare activeProviderId: string;

  @ApiProperty({ format: 'uuid' })
  declare activeModelId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  declare fallbackProviderId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  declare fallbackModelId?: string | null;
}

export class LlmModelResponseSwaggerDto implements LlmModelResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  providerId!: string;

  @ApiProperty({ example: 'gemini-2.5-flash' })
  modelId!: string;

  @ApiProperty({ example: 'Gemini 2.5 Flash' })
  displayName!: string;

  @ApiProperty()
  enabled!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class LlmProviderResponseSwaggerDto implements LlmProviderResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Google Gemini' })
  name!: string;

  @ApiProperty({ enum: LlmProviderType })
  type!: LlmProviderType;

  @ApiProperty({ nullable: true })
  baseUrl!: string | null;

  @ApiProperty()
  enabled!: boolean;

  @ApiProperty()
  timeoutMs!: number;

  @ApiProperty({ description: 'Indicates whether an encrypted API key is stored' })
  hasApiKey!: boolean;

  @ApiProperty({ nullable: true })
  apiKeyUpdatedAt!: string | null;

  @ApiProperty({ type: [LlmModelResponseSwaggerDto] })
  models!: LlmModelResponseSwaggerDto[];

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class LlmRoutingConfigResponseSwaggerDto implements LlmRoutingConfigResponseDto {
  @ApiProperty({ example: 'default' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  activeProviderId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  activeModelId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  fallbackProviderId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  fallbackModelId!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class TestLlmProviderResponseSwaggerDto implements TestLlmProviderResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ format: 'uuid' })
  providerId!: string;

  @ApiProperty({ enum: LlmProviderType })
  providerType!: LlmProviderType;

  @ApiProperty()
  modelId!: string;

  @ApiProperty()
  latencyMs!: number;

  @ApiProperty()
  message!: string;
}
