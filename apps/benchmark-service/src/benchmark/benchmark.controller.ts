import { Controller, ParseUUIDPipe } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type {
  BenchmarkDatasetInfoDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
  BenchmarkStreamEventDto,
  DeleteAllBenchmarkRunsResponseDto,
  DeleteBenchmarkRunResponseDto,
} from '@semcache/shared-dtos';
import { type AuthenticatedUser, SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import type { Observable } from 'rxjs';
import { BenchmarkPolicy } from '../policies/benchmark.policy';
import { BenchmarkService } from './benchmark.service';
import { StartBenchmarkRunDto } from './dto/benchmark.dto';

@Controller()
export class BenchmarkController {
  constructor(private readonly benchmarkService: BenchmarkService) {}

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_DATASET_INFO)
  getDatasetInfo(): BenchmarkDatasetInfoDto {
    return this.benchmarkService.getDatasetInfo();
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_START)
  async startRun(
    @CurrentUser() user: AuthenticatedUser,
    @Payload('body') dto: StartBenchmarkRunDto,
    @Payload('authCookie') authCookie?: string,
    @Payload('requestOrigin') requestOrigin?: string,
  ): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkService.startRun(dto, user.id, authCookie, requestOrigin);
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_LIST)
  async listRuns(): Promise<BenchmarkRunSummaryDto[]> {
    return this.benchmarkService.listRuns();
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_GET)
  async getRun(@Payload('runId', ParseUUIDPipe) runId: string): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkService.getRun(runId);
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_STREAM)
  streamRun(@Payload('runId', ParseUUIDPipe) runId: string): Observable<BenchmarkStreamEventDto> {
    return this.benchmarkService.streamRun(runId);
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_CANCEL)
  async cancelRun(@Payload('runId', ParseUUIDPipe) runId: string): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkService.cancelRun(runId);
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_DELETE)
  async deleteRun(
    @Payload('runId', ParseUUIDPipe) runId: string,
  ): Promise<DeleteBenchmarkRunResponseDto> {
    return this.benchmarkService.deleteRun(runId);
  }

  @Can(BenchmarkPolicy, 'manageBenchmarks')
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_DELETE_ALL)
  async deleteAllRuns(): Promise<DeleteAllBenchmarkRunsResponseDto> {
    return this.benchmarkService.deleteAllRuns();
  }
}
