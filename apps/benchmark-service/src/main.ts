import { bootstrapTcpMicroservice } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { AppModule } from './app.module';
import { benchmarkEnvSchema } from './config/benchmark.env';

void bootstrapTcpMicroservice(AppModule, benchmarkEnvSchema, ServiceName.BENCHMARK_SERVICE);
