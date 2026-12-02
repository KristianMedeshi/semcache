import { Module } from '@nestjs/common';
import { InternalIdentityAuth } from '../auth/internal-identity.provider';
import { DatabaseModule } from '../db/database.module';
import { BenchmarkPolicy } from '../policies/benchmark.policy';
import { BenchmarkController } from './benchmark.controller';
import { BenchmarkGatewayHttpClient } from './benchmark-gateway-http.client';
import { BenchmarkRepository } from './benchmark.repository';
import { BenchmarkRunnerService } from './benchmark-runner.service';
import { BenchmarkService } from './benchmark.service';
import { DatasetLoaderService } from './dataset-loader.service';
import { PrometheusClientService } from './prometheus-client.service';

@Module({
  imports: [DatabaseModule],
  controllers: [BenchmarkController],
  providers: [
    InternalIdentityAuth,
    BenchmarkPolicy,
    DatasetLoaderService,
    PrometheusClientService,
    BenchmarkGatewayHttpClient,
    BenchmarkRepository,
    BenchmarkRunnerService,
    BenchmarkService,
  ],
  exports: [BenchmarkService],
})
export class BenchmarkModule {}
