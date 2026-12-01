import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService, instrumentPgPool } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { LlmEnv } from '../config/llm.env';
import * as schema from './schema';

export const LLM_PG_POOL = Symbol('LLM_PG_POOL');
export const LLM_DRIZZLE = Symbol('LLM_DRIZZLE');
export type LlmDatabase = NodePgDatabase<typeof schema>;

@Module({
  providers: [
    {
      provide: LLM_PG_POOL,
      useFactory: (config: ConfigService<LlmEnv, true>): Pool => {
        return instrumentPgPool(
          new Pool({
            connectionString: config.get('DATABASE_URL') || undefined,
          }),
          ServiceName.LLM_SERVICE,
        );
      },
      inject: [ConfigService],
    },
    {
      provide: LLM_DRIZZLE,
      useFactory: (pool: Pool): LlmDatabase => {
        return drizzle(pool, { schema });
      },
      inject: [LLM_PG_POOL],
    },
  ],
  exports: [LLM_DRIZZLE, LLM_PG_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(LLM_PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
