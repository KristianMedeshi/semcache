import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService, instrumentPgPool } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { BenchmarkEnv } from '../config/benchmark.env';
import * as schema from './schema';

export const BENCHMARK_PG_POOL = Symbol('BENCHMARK_PG_POOL');
export const BENCHMARK_DRIZZLE = Symbol('BENCHMARK_DRIZZLE');
export type BenchmarkDatabase = NodePgDatabase<typeof schema>;

@Module({
  providers: [
    {
      provide: BENCHMARK_PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<BenchmarkEnv, true>): Pool =>
        instrumentPgPool(
          new Pool({ connectionString: config.get('DATABASE_URL') || undefined }),
          ServiceName.BENCHMARK_SERVICE,
        ),
    },
    {
      provide: BENCHMARK_DRIZZLE,
      inject: [BENCHMARK_PG_POOL],
      useFactory: (pool: Pool): BenchmarkDatabase => drizzle(pool, { schema }),
    },
  ],
  exports: [BENCHMARK_DRIZZLE, BENCHMARK_PG_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(BENCHMARK_PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
