import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { createTcpClientProvider } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { GatewayAuthModule } from '../auth/gateway-auth.module';
import { BENCHMARK_SERVICE_CLIENT, BenchmarkProxyService } from './benchmark-proxy.service';
import { GatewayBenchmarksController } from './gateway-benchmarks.controller';

@Module({
  imports: [GatewayAuthModule],
  controllers: [GatewayBenchmarksController],
  providers: [
    createTcpClientProvider(BENCHMARK_SERVICE_CLIENT, ServiceName.BENCHMARK_SERVICE),
    BenchmarkProxyService,
  ],
})
export class GatewayBenchmarksModule implements OnModuleDestroy {
  constructor(@Inject(BENCHMARK_SERVICE_CLIENT) private readonly benchmarkClient: ClientProxy) {}

  async onModuleDestroy(): Promise<void> {
    await this.benchmarkClient.close();
  }
}
