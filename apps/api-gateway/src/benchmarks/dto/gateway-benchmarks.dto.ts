import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BENCHMARK_VALIDATION_LIMITS,
  type BenchmarkDatasetInfoDto,
  type BenchmarkDbStatsSnapshotDto,
  type BenchmarkHypothesisCheckDto,
  type BenchmarkHypothesisValidationDto,
  type BenchmarkInvalidationTestResultDto,
  type BenchmarkLatencyStatsDto,
  type BenchmarkModeResultDto,
  type BenchmarkPrometheusSnapshotDto,
  type BenchmarkRunDetailDto,
  type BenchmarkRunSummaryDto,
  type DeleteAllBenchmarkRunsResponseDto,
  type DeleteBenchmarkRunResponseDto,
  type StartBenchmarkRunRequestDto,
} from '@semcache/shared-dtos';
import {
  BenchmarkModeStatus,
  BenchmarkRunStatus,
  CacheHitStatus,
  CacheMode,
} from '@semcache/shared-types';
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

export class GatewayStartBenchmarkRunDto implements StartBenchmarkRunRequestDto {
  @ApiProperty({
    minimum: BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS,
    maximum: BENCHMARK_VALIDATION_LIMITS.MAX_REQUESTS,
    example: 100,
  })
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_REQUESTS)
  totalRequests!: number;

  @ApiProperty({
    enum: CacheMode,
    isArray: true,
    example: [CacheMode.DISABLED, CacheMode.FIXED, CacheMode.ADAPTIVE],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(BENCHMARK_VALIDATION_LIMITS.MAX_MODES)
  @ArrayUnique()
  @IsEnum(CacheMode, { each: true })
  modes!: CacheMode[];

  @ApiPropertyOptional({
    minimum: BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY,
    maximum: BENCHMARK_VALIDATION_LIMITS.MAX_CONCURRENCY,
    default: BENCHMARK_VALIDATION_LIMITS.DEFAULT_CONCURRENCY,
  })
  @IsOptional()
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_CONCURRENCY)
  concurrency?: number;

  @ApiPropertyOptional({
    minimum: BENCHMARK_VALIDATION_LIMITS.MIN_THRESHOLD,
    maximum: BENCHMARK_VALIDATION_LIMITS.MAX_THRESHOLD,
    default: BENCHMARK_VALIDATION_LIMITS.DEFAULT_FIXED_THRESHOLD,
  })
  @IsOptional()
  @IsNumber()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_THRESHOLD)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_THRESHOLD)
  fixedThreshold?: number;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  clearCacheBeforeEachMode?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  ensureKbIngested?: boolean;

  @ApiPropertyOptional({
    minimum: BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM,
    maximum: BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM,
    default: BENCHMARK_VALIDATION_LIMITS.DEFAULT_MAX_LLM_RPM,
  })
  @IsOptional()
  @IsInt()
  @Min(BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM)
  @Max(BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM)
  maxLlmRpm?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  runInvalidationTest?: boolean;
}

export class BenchmarkLatencyStatsSwaggerDto implements BenchmarkLatencyStatsDto {
  @ApiProperty({ example: 8.2 })
  min!: number;
  @ApiProperty({ example: 42.5 })
  avg!: number;
  @ApiProperty({ example: 21.4 })
  p50!: number;
  @ApiProperty({ example: 185.0 })
  p95!: number;
  @ApiProperty({ example: 310.2 })
  p99!: number;
  @ApiProperty({ example: 412.9 })
  max!: number;
}

export class BenchmarkModeResultSwaggerDto implements BenchmarkModeResultDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  runId!: string;
  @ApiProperty({ enum: CacheMode })
  mode!: CacheMode;
  @ApiProperty({ enum: BenchmarkModeStatus })
  status!: BenchmarkModeStatus;
  @ApiProperty()
  totalRequests!: number;
  @ApiProperty()
  completedRequests!: number;
  @ApiProperty()
  failedRequests!: number;
  @ApiProperty()
  durationMs!: number;
  @ApiProperty()
  rps!: number;
  @ApiProperty()
  errorRate!: number;
  @ApiProperty({ type: BenchmarkLatencyStatsSwaggerDto })
  latencyMs!: BenchmarkLatencyStatsSwaggerDto;
  @ApiProperty()
  cacheHitRate!: number;
  @ApiProperty()
  cacheFalseHitRate!: number;
  @ApiProperty()
  hardNegativeFalseHitRate!: number;
  @ApiProperty()
  paraphraseHitRate!: number;
  @ApiProperty()
  cacheSourceLinkageRate!: number;
  @ApiProperty()
  responseAccuracy!: number;
  @ApiProperty()
  tokensConsumed!: number;
  @ApiProperty()
  tokensSaved!: number;
  @ApiProperty()
  estimatedCostUsd!: number;
  @ApiProperty()
  estimatedCostSavedUsd!: number;
  @ApiProperty({ nullable: true })
  prometheusMetrics!: BenchmarkPrometheusSnapshotDto | null;
  @ApiProperty({ nullable: true })
  dbStats!: BenchmarkDbStatsSnapshotDto | null;
  @ApiProperty({ nullable: true })
  grafanaUrl!: string | null;
  @ApiProperty({ nullable: true })
  errorMessage!: string | null;
  @ApiProperty({ nullable: true })
  startedAt!: string | null;
  @ApiProperty({ nullable: true })
  finishedAt!: string | null;
}

export class BenchmarkHypothesisCheckSwaggerDto implements BenchmarkHypothesisCheckDto {
  @ApiProperty({ nullable: true })
  passed!: boolean | null;
  @ApiProperty({ nullable: true })
  actual!: number | null;
  @ApiProperty({ nullable: true })
  target!: number | null;
  @ApiProperty()
  summary!: string;
}

export class BenchmarkHypothesisValidationSwaggerDto implements BenchmarkHypothesisValidationDto {
  @ApiProperty({ type: BenchmarkHypothesisCheckSwaggerDto })
  adaptiveHitRateGeFixed!: BenchmarkHypothesisCheckSwaggerDto;
  @ApiProperty({ type: BenchmarkHypothesisCheckSwaggerDto })
  falseHitRateReduced2x!: BenchmarkHypothesisCheckSwaggerDto;
  @ApiProperty({ type: BenchmarkHypothesisCheckSwaggerDto })
  costReduced40Percent!: BenchmarkHypothesisCheckSwaggerDto;
  @ApiProperty({ nullable: true })
  allPassed!: boolean | null;
}

export class BenchmarkInvalidationTestResultSwaggerDto
  implements BenchmarkInvalidationTestResultDto
{
  @ApiProperty()
  passed!: boolean;
  @ApiProperty({ nullable: true })
  documentId!: string | null;
  @ApiProperty({ enum: CacheHitStatus, nullable: true })
  initialStatus!: CacheHitStatus | null;
  @ApiProperty({ enum: CacheHitStatus, nullable: true })
  warmHitStatus!: CacheHitStatus | null;
  @ApiProperty({ enum: CacheHitStatus, nullable: true })
  postUpdateStatus!: CacheHitStatus | null;
  @ApiProperty()
  invalidated!: boolean;
  @ApiProperty()
  durationMs!: number;
  @ApiProperty({ nullable: true })
  errorMessage!: string | null;
}

export class BenchmarkRunSummarySwaggerDto implements BenchmarkRunSummaryDto {
  @ApiProperty()
  id!: string;
  @ApiProperty({ enum: BenchmarkRunStatus })
  status!: BenchmarkRunStatus;
  @ApiProperty()
  totalRequestsPerMode!: number;
  @ApiProperty()
  concurrency!: number;
  @ApiProperty()
  fixedThreshold!: number;
  @ApiProperty({ nullable: true })
  model!: string | null;
  @ApiProperty({ enum: CacheMode, isArray: true })
  modes!: CacheMode[];
  @ApiProperty({ enum: CacheMode, nullable: true })
  currentMode!: CacheMode | null;
  @ApiProperty()
  completedRequests!: number;
  @ApiProperty()
  totalPlannedRequests!: number;
  @ApiProperty()
  progressPercent!: number;
  @ApiProperty()
  clearCacheBeforeEachMode!: boolean;
  @ApiProperty()
  ensureKbIngested!: boolean;
  @ApiProperty()
  maxLlmRpm!: number;
  @ApiProperty()
  runInvalidationTest!: boolean;
  @ApiProperty({ type: BenchmarkInvalidationTestResultSwaggerDto, nullable: true })
  invalidationResult!: BenchmarkInvalidationTestResultSwaggerDto | null;
  @ApiProperty({ nullable: true })
  triggeredBy!: string | null;
  @ApiProperty({ nullable: true })
  grafanaUrl!: string | null;
  @ApiProperty({ nullable: true })
  errorMessage!: string | null;
  @ApiProperty({ nullable: true })
  startedAt!: string | null;
  @ApiProperty({ nullable: true })
  finishedAt!: string | null;
  @ApiProperty()
  createdAt!: string;
  @ApiProperty()
  updatedAt!: string;
}

export class BenchmarkRunDetailSwaggerDto
  extends BenchmarkRunSummarySwaggerDto
  implements BenchmarkRunDetailDto
{
  @ApiProperty({ type: [BenchmarkModeResultSwaggerDto] })
  modeResults!: BenchmarkModeResultSwaggerDto[];
  @ApiProperty({ type: BenchmarkHypothesisValidationSwaggerDto, nullable: true })
  hypothesisValidation!: BenchmarkHypothesisValidationSwaggerDto | null;
}

export class BenchmarkDatasetInfoSwaggerDto implements BenchmarkDatasetInfoDto {
  @ApiProperty()
  datasetName!: string;
  @ApiProperty()
  totalQueries!: number;
  @ApiProperty()
  countsByType!: { base: number; paraphrase: number; hard_negative: number };
  @ApiProperty()
  kbAvailable!: boolean;
  @ApiProperty()
  kbDocumentCount!: number;
  @ApiProperty({ nullable: true })
  grafanaBaseUrl!: string | null;
}

export class DeleteBenchmarkRunResponseSwaggerDto implements DeleteBenchmarkRunResponseDto {
  @ApiProperty()
  id!: string;
  @ApiProperty({ example: true })
  deleted!: true;
}

export class DeleteAllBenchmarkRunsResponseSwaggerDto
  implements DeleteAllBenchmarkRunsResponseDto
{
  @ApiProperty({ example: 3 })
  deletedCount!: number;
  @ApiProperty({ example: true })
  deleted!: true;
}
