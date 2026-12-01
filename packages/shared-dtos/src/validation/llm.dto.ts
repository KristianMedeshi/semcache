import { LlmProviderType } from '@semcache/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  type CreateLlmModelInputDto,
  type CreateLlmProviderRequestDto,
  LLM_PROVIDER_VALIDATION_LIMITS,
  type ReplaceLlmProviderApiKeyRequestDto,
  type TestLlmProviderRequestDto,
  type UpdateLlmModelRequestDto,
  type UpdateLlmProviderRequestDto,
  type UpdateLlmRoutingConfigRequestDto,
} from '../index';
import { isDefined, trimString } from './dialogs.dto';

export const normalizeNullableUrl = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

const isDefinedNonNull = (_: unknown, value: unknown): boolean =>
  value !== undefined && value !== null;

export class CreateLlmModelDto implements CreateLlmModelInputDto {
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH)
  modelId!: string;

  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.DISPLAY_NAME_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.DISPLAY_NAME_MAX_LENGTH)
  displayName?: string;

  @ValidateIf(isDefined)
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateLlmModelDto implements UpdateLlmModelRequestDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH)
  modelId?: string;

  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.DISPLAY_NAME_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.DISPLAY_NAME_MAX_LENGTH)
  displayName?: string;

  @ValidateIf(isDefined)
  @IsBoolean()
  enabled?: boolean;
}

export class CreateLlmProviderDto implements CreateLlmProviderRequestDto {
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.NAME_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.NAME_MAX_LENGTH)
  name!: string;

  @IsEnum(LlmProviderType)
  type!: LlmProviderType;

  @IsOptional()
  @Transform(normalizeNullableUrl)
  @ValidateIf(isDefinedNonNull)
  @IsString()
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.BASE_URL_MAX_LENGTH)
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  baseUrl?: string | null;

  @ValidateIf(
    (o: CreateLlmProviderDto) =>
      o.type !== LlmProviderType.LM_STUDIO ||
      (typeof o.apiKey === 'string' && o.apiKey.trim().length > 0),
  )
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MAX_LENGTH)
  apiKey?: string;

  @ValidateIf(isDefined)
  @IsBoolean()
  enabled?: boolean;

  @ValidateIf(isDefined)
  @IsInt()
  @Min(LLM_PROVIDER_VALIDATION_LIMITS.MIN_TIMEOUT_MS)
  @Max(LLM_PROVIDER_VALIDATION_LIMITS.MAX_TIMEOUT_MS)
  timeoutMs?: number;

  @ValidateIf(isDefined)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateLlmModelDto)
  models?: CreateLlmModelDto[];
}

export class UpdateLlmProviderDto implements UpdateLlmProviderRequestDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.NAME_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(normalizeNullableUrl)
  @ValidateIf(isDefinedNonNull)
  @IsString()
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.BASE_URL_MAX_LENGTH)
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  baseUrl?: string | null;

  @ValidateIf(isDefined)
  @IsBoolean()
  enabled?: boolean;

  @ValidateIf(isDefined)
  @IsInt()
  @Min(LLM_PROVIDER_VALIDATION_LIMITS.MIN_TIMEOUT_MS)
  @Max(LLM_PROVIDER_VALIDATION_LIMITS.MAX_TIMEOUT_MS)
  timeoutMs?: number;
}

export class ReplaceLlmProviderApiKeyDto implements ReplaceLlmProviderApiKeyRequestDto {
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MAX_LENGTH)
  apiKey!: string;
}

export class TestLlmProviderDto implements TestLlmProviderRequestDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MIN_LENGTH)
  @MaxLength(LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH)
  modelId?: string;
}

export class UpdateLlmRoutingConfigDto implements UpdateLlmRoutingConfigRequestDto {
  @IsUUID()
  activeProviderId!: string;

  @IsUUID()
  activeModelId!: string;

  @IsOptional()
  @ValidateIf(isDefinedNonNull)
  @IsUUID()
  fallbackProviderId?: string | null;

  @IsOptional()
  @ValidateIf(isDefinedNonNull)
  @IsUUID()
  fallbackModelId?: string | null;
}
