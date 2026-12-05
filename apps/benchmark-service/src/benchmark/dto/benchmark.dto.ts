import {
  BENCHMARK_VALIDATION_LIMITS,
  type StartBenchmarkRunRequestDto,
} from '@semcache/shared-dtos';
import { CacheMode } from '@semcache/shared-types';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class StartBenchmarkRunDto implements StartBenchmarkRunRequestDto {
  @IsInt()
  @IsIn([...BENCHMARK_VALIDATION_LIMITS.ALLOWED_REQUEST_COUNTS])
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
  concurrency: number = BENCHMARK_VALIDATION_LIMITS.DEFAULT_CONCURRENCY;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsBoolean()
  clearCacheBeforeEachMode = true;

  @IsOptional()
  @IsBoolean()
  ensureKbIngested = true;

  @IsOptional()
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM)
  maxLlmRpm: number = BENCHMARK_VALIDATION_LIMITS.DEFAULT_MAX_LLM_RPM;

  @IsOptional()
  @IsBoolean()
  runInvalidationTest = false;
}
