import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type {
  BenchmarkDatasetInfoDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
  DeleteAllBenchmarkRunsResponseDto,
  DeleteBenchmarkRunResponseDto,
} from '@semcache/shared-dtos';
import { SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import { GatewayAccessPolicy } from '../auth/policies/gateway-access.policy';
import { ApiStandardErrors } from '../common/swagger/api-responses.decorator';
import { SWAGGER_COOKIE_AUTH_NAME } from '../swagger';
import { BenchmarkProxyService } from './benchmark-proxy.service';
import {
  BenchmarkDatasetInfoSwaggerDto,
  BenchmarkRunDetailSwaggerDto,
  BenchmarkRunSummarySwaggerDto,
  DeleteAllBenchmarkRunsResponseSwaggerDto,
  DeleteBenchmarkRunResponseSwaggerDto,
  GatewayStartBenchmarkRunDto,
} from './dto/gateway-benchmarks.dto';

@ApiTags('Benchmarks')
@ApiCookieAuth(SWAGGER_COOKIE_AUTH_NAME)
@Can(GatewayAccessPolicy, 'manageBenchmarks')
@Controller('benchmarks')
export class GatewayBenchmarksController {
  constructor(private readonly benchmarkProxyService: BenchmarkProxyService) {}

  @Get('dataset')
  @ApiOperation({
    summary: 'Get benchmark dataset metadata and Grafana base URL',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: BenchmarkDatasetInfoSwaggerDto })
  @ApiStandardErrors({ auth: true, forbidden: true })
  async getDatasetInfo(@Headers('cookie') cookie?: string): Promise<BenchmarkDatasetInfoDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<BenchmarkDatasetInfoDto>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_DATASET_INFO,
    );
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Start an asynchronous multi-mode background benchmark run',
    description: 'Authorized roles: ADMIN',
  })
  @ApiAcceptedResponse({ type: BenchmarkRunDetailSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, conflict: true })
  async startRun(
    @Body() body: GatewayStartBenchmarkRunDto,
    @Headers('cookie') cookie?: string,
    @Headers('origin') origin?: string,
  ): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<
      BenchmarkRunDetailDto,
      GatewayStartBenchmarkRunDto
    >(cookie, SERVICE_TCP_PATTERNS.BENCHMARKS_START, {
      body,
      ...(cookie ? { authCookie: cookie } : {}),
      ...(origin ? { requestOrigin: origin } : {}),
    });
  }

  @Get()
  @ApiOperation({
    summary: 'List historical and active benchmark runs',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: [BenchmarkRunSummarySwaggerDto] })
  @ApiStandardErrors({ auth: true, forbidden: true })
  async listRuns(@Headers('cookie') cookie?: string): Promise<BenchmarkRunSummaryDto[]> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<BenchmarkRunSummaryDto[]>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_LIST,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get benchmark run status and per-mode metrics',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: BenchmarkRunDetailSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async getRun(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('cookie') cookie?: string,
  ): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<BenchmarkRunDetailDto>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_GET,
      { runId: id },
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel an active benchmark run',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: BenchmarkRunDetailSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true, conflict: true })
  async cancelRun(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('cookie') cookie?: string,
  ): Promise<BenchmarkRunDetailDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<BenchmarkRunDetailDto>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_CANCEL,
      { runId: id },
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a finished benchmark run',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: DeleteBenchmarkRunResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true, conflict: true })
  async deleteRun(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('cookie') cookie?: string,
  ): Promise<DeleteBenchmarkRunResponseDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<DeleteBenchmarkRunResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_DELETE,
      { runId: id },
    );
  }

  @Delete()
  @ApiOperation({
    summary: 'Delete all finished benchmark runs',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: DeleteAllBenchmarkRunsResponseSwaggerDto })
  @ApiStandardErrors({ auth: true, forbidden: true, conflict: true })
  async deleteAllRuns(
    @Headers('cookie') cookie?: string,
  ): Promise<DeleteAllBenchmarkRunsResponseDto> {
    return this.benchmarkProxyService.forwardBenchmarkRequest<DeleteAllBenchmarkRunsResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_DELETE_ALL,
    );
  }
}
