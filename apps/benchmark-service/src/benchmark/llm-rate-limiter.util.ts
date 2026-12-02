const WINDOW_MS = 60_000;
const MAX_BURST_ALLOWANCE = 8;

export interface LlmRpmSlot {
  id: number;
}

/**
 * Rolling 60-second outbound LLM RPM limiter with smooth spacing and cache-hit slot refunds.
 *
 * Workers acquire a slot before sending a dialog turn. If the turn resolves from the semantic
 * cache (`CacheHitStatus.HIT`), `refund(slot)` immediately returns the slot so cache hits run
 * at full speed while cache misses/bypasses never exceed `maxRpm` requests per minute.
 */
export class LlmRpmLimiter {
  private readonly maxRpm: number;
  private readonly minSpacingMs: number;
  private readonly activeSlots: Array<{ id: number; timestamp: number }> = [];
  private nextSlotId = 1;
  private lastIssuedAt = 0;
  private pausedUntil = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(maxRpm: number) {
    const normalized = Number.isFinite(maxRpm) ? Math.floor(maxRpm) : 900;
    this.maxRpm = Math.max(1, Math.min(1_000, normalized));
    this.minSpacingMs = Math.floor(WINDOW_MS / this.maxRpm);
  }

  getMaxRpm(): number {
    return this.maxRpm;
  }

  async acquire(signal?: AbortSignal): Promise<LlmRpmSlot> {
    if (signal?.aborted) {
      throw new Error('Aborted');
    }

    let acquired: LlmRpmSlot | undefined;
    const run = this.queue.then(async () => {
      acquired = await this.waitForSlot(signal);
    });
    this.queue = run.catch(() => undefined);
    await run;

    if (!acquired) {
      throw new Error('Failed to acquire LLM RPM slot');
    }
    return acquired;
  }

  refund(slot: LlmRpmSlot): void {
    const index = this.activeSlots.findIndex((entry) => entry.id === slot.id);
    if (index !== -1) {
      this.activeSlots.splice(index, 1);
    }
  }

  pauseFor(durationMs: number): void {
    const target = Date.now() + Math.max(250, durationMs);
    if (target > this.pausedUntil) {
      this.pausedUntil = target;
    }
  }

  private async waitForSlot(signal?: AbortSignal): Promise<LlmRpmSlot> {
    while (true) {
      if (signal?.aborted) {
        throw new Error('Aborted');
      }

      const now = Date.now();
      if (now < this.pausedUntil) {
        await abortableSleep(this.pausedUntil - now, signal);
        continue;
      }

      const cutoff = now - WINDOW_MS;
      while (this.activeSlots.length > 0 && (this.activeSlots[0]?.timestamp ?? 0) <= cutoff) {
        this.activeSlots.shift();
      }

      if (this.activeSlots.length >= this.maxRpm) {
        const oldest = this.activeSlots[0]?.timestamp ?? now;
        const waitMs = Math.max(10, oldest + WINDOW_MS - now + 5);
        await abortableSleep(waitMs, signal);
        continue;
      }

      // Allow a small initial burst (up to 8 concurrent workers) then pace smoothly
      if (this.activeSlots.length >= MAX_BURST_ALLOWANCE && this.minSpacingMs > 0) {
        const nextAllowedAt = this.lastIssuedAt + this.minSpacingMs;
        if (now < nextAllowedAt) {
          await abortableSleep(nextAllowedAt - now, signal);
          continue;
        }
      }

      const slot = { id: this.nextSlotId++, timestamp: now };
      this.activeSlots.push(slot);
      this.lastIssuedAt = now;
      return { id: slot.id };
    }
  }
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  if (signal?.aborted) {
    return Promise.reject(new Error('Aborted'));
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
