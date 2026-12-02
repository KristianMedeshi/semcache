import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { SharedConfigModule, createRpcGlobalProviders } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import './auth/benchmark-auth-types';
import { BenchmarkModule } from './benchmark/benchmark.module';
import { benchmarkEnvSchema } from './config/benchmark.env';
import { DatabaseModule } from './db/database.module';

@Module({
  imports: [
    SharedConfigModule.forRoot(benchmarkEnvSchema),
    DatabaseModule,
    AuthenticationModule.forRoot({}),
    AuthorizationModule.forRoot(),
    BenchmarkModule,
  ],
  controllers: [AppController],
  providers: [AppService, ...createRpcGlobalProviders(ServiceName.BENCHMARK_SERVICE)],
})
export class AppModule {}
