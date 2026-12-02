import {
  BENCHMARK_VALIDATION_LIMITS,
  type StartBenchmarkRunRequestDto,
} from '@semcache/shared-dtos';
import { CacheMode } from '@semcache/shared-types';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class StartBenchmarkRunDto implements StartBenchmarkRunRequestDto {
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_REQUESTS)
  totalRequests!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(BENCHMARK_VALIDATION_LIMITS.MAX_MODES)
  @ArrayUnique()
  @IsEnum(CacheMode, { each: true })
  modes!: CacheMode[];

  @IsOptional()
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_CONCURRENCY)
  concurrency?: number;

  @IsOptional()
  @IsNumber()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_THRESHOLD)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_THRESHOLD)
  fixedThreshold?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsBoolean()
  clearCacheBeforeEachMode?: boolean;

  @IsOptional()
  @IsBoolean()
  ensureKbIngested?: boolean;

  @IsOptional()
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM)
  maxLlmRpm?: number;

  @IsOptional()
  @IsBoolean()
  runInvalidationTest?: boolean;
}
