import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import type { LlmEnv } from '../config/llm.env';

const WINDOW_MS = 60_000;
const DEFAULT_MAX_RPM = 900;

/**
 * Rolling 60-second outbound rate limiter for cloud LLM providers (`OPENROUTER`, `GEMINI`).
 * Serializes slot acquisition so concurrent requests never exceed `LLM_MAX_RPM`.
 */
@Injectable()
export class LlmRateLimiterService {
  private readonly logger = new Logger(LlmRateLimiterService.name);
  private maxRpm: number;
  private bypassInTest: boolean;
  private readonly timestamps: number[] = [];
  private pausedUntil = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(@Optional() config?: ConfigService<LlmEnv, true>) {
    this.maxRpm = config?.get('LLM_MAX_RPM') ?? DEFAULT_MAX_RPM;
    this.bypassInTest = process.env.NODE_ENV === 'test';
  }

  static createForTest(options: { maxRpm?: number; bypassInTest?: boolean }): LlmRateLimiterService {
    const instance = new LlmRateLimiterService();
    if (options.maxRpm !== undefined) {
      instance.maxRpm = options.maxRpm;
    }
    if (options.bypassInTest !== undefined) {
      instance.bypassInTest = options.bypassInTest;
    }
    return instance;
  }

  async acquire(providerType?: LlmProviderType): Promise<void> {
    if (this.maxRpm <= 0 || this.bypassInTest || providerType === LlmProviderType.LM_STUDIO) {
      return;
    }

    const run = this.queue.then(() => this.waitForSlot());
    this.queue = run.catch(() => undefined);
    return run;
  }

  notifyRateLimited(retryAfterMs = 5_000): void {
    const target = Date.now() + Math.max(500, retryAfterMs);
    if (target > this.pausedUntil) {
      this.pausedUntil = target;
      this.logger.warn(
        `Upstream LLM provider returned 429; pausing outbound LLM requests for ${Math.round(retryAfterMs)}ms`,
      );
    }
  }

  private async waitForSlot(): Promise<void> {
    while (true) {
      const now = Date.now();
      if (now < this.pausedUntil) {
        await sleep(this.pausedUntil - now);
        continue;
      }

      const cutoff = now - WINDOW_MS;
      while (this.timestamps.length > 0 && (this.timestamps[0] as number) <= cutoff) {
        this.timestamps.shift();
      }

      if (this.timestamps.length < this.maxRpm) {
        this.timestamps.push(now);
        return;
      }

      const oldest = this.timestamps[0] as number;
      const waitMs = Math.max(10, oldest + WINDOW_MS - now + 5);
      await sleep(waitMs);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
