import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { ClientProxy } from '@nestjs/microservices';
import type { BenchmarkTcpRequestDto } from '@semcache/shared-dtos';
import { AuthProxyService } from '../auth/auth-proxy.service';
import { BaseTcpProxyService } from '../common/base-tcp-proxy.service';

export const BENCHMARK_SERVICE_CLIENT = Symbol('BENCHMARK_SERVICE_CLIENT');

@Injectable()
export class BenchmarkProxyService extends BaseTcpProxyService {
  protected readonly logger = new Logger(BenchmarkProxyService.name);

  constructor(
    authProxyService: AuthProxyService,
    @Inject(BENCHMARK_SERVICE_CLIENT) private readonly benchmarkClient: ClientProxy,
    @Optional() authContext?: AuthenticationContext,
  ) {
    super(authProxyService, authContext);
  }

  async forwardBenchmarkRequest<TResult = unknown, TBody = undefined>(
    cookieHeader: string | undefined,
    pattern: string,
    options?: {
      runId?: string;
      body?: TBody;
      authCookie?: string;
      requestOrigin?: string;
    },
  ): Promise<TResult> {
    const identityHeaders = await this.buildIdentityHeaders(
      cookieHeader,
      'gateway-benchmark-proxy',
    );

    const payload: BenchmarkTcpRequestDto<TBody> = {
      headers: identityHeaders,
      ...options,
    };

    return this.sendTcp<TResult>(
      this.benchmarkClient,
      pattern,
      payload,
      'gateway.benchmark_proxy.network_error',
      'Benchmark service unavailable',
    );
  }
}
