import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { formatRpcErrorMessage } from '@semcache/shared-config';
import type {
  BenchmarkDatasetInfoDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
  BenchmarkStreamEventDto,
  DeleteAllBenchmarkRunsResponseDto,
  DeleteBenchmarkRunResponseDto,
} from '@semcache/shared-dtos';
import { SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import type { Response } from 'express';
import type { Observable } from 'rxjs';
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

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
} as const;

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

  @Get(':id/stream')
  @ApiOperation({
    summary: 'Stream real-time benchmark run progress and final metrics over SSE',
    description: 'Authorized roles: ADMIN',
  })
  @ApiProduces('text/event-stream')
  @ApiOkResponse({
    description: 'Server-Sent Events stream of BenchmarkStreamEventDto payloads',
  })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async streamRun(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @Headers('cookie') cookie?: string,
  ): Promise<void> {
    const stream$ = await this.benchmarkProxyService.createBenchmarkStream(
      cookie,
      SERVICE_TCP_PATTERNS.BENCHMARKS_STREAM,
      id,
    );
    await this.pipeSseResponse(res, stream$);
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

  private pipeSseResponse(
    res: Response,
    stream$: Observable<BenchmarkStreamEventDto>,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let headersSent = false;
      let settled = false;

      const subscription = stream$.subscribe({
        next: (event) => {
          if (!headersSent) {
            headersSent = true;
            res.writeHead(HttpStatus.OK, SSE_HEADERS);
          }
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        },
        error: (error: unknown) => {
          const httpError =
            error instanceof HttpException
              ? error
              : new HttpException('Streaming error', HttpStatus.BAD_GATEWAY);
          if (!headersSent) {
            if (!settled) {
              settled = true;
              reject(httpError);
            }
            return;
          }

          res.write(
            `data: ${JSON.stringify({
              type: 'error',
              statusCode: httpError.getStatus(),
              message: formatRpcErrorMessage(
                { statusCode: httpError.getStatus(), message: httpError.message },
                'Streaming error',
              ),
            })}\n\n`,
          );
          res.end();
          if (!settled) {
            settled = true;
            resolve();
          }
        },
        complete: () => {
          if (!headersSent) {
            headersSent = true;
            res.writeHead(HttpStatus.OK, SSE_HEADERS);
          }
          res.end();
          if (!settled) {
            settled = true;
            resolve();
          }
        },
      });

      res.on('close', () => {
        subscription.unsubscribe();
        if (!settled) {
          settled = true;
          resolve();
        }
      });
    });
  }
}
