import { LlmProviderType } from '@semcache/shared-types';
import { LlmRateLimiterService } from './llm-rate-limiter.service';

describe('LlmRateLimiterService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('bypasses rate limiting for local LM Studio or when maxRpm is 0', async () => {
    const limiter = LlmRateLimiterService.createForTest({ maxRpm: 1, bypassInTest: false });
    const start = Date.now();
    await limiter.acquire(LlmProviderType.LM_STUDIO);
    await limiter.acquire(LlmProviderType.LM_STUDIO);
    expect(Date.now() - start).toBeLessThan(100);

    const disabledLimiter = LlmRateLimiterService.createForTest({
      maxRpm: 0,
      bypassInTest: false,
    });
    await disabledLimiter.acquire(LlmProviderType.GEMINI);
    await disabledLimiter.acquire(LlmProviderType.GEMINI);
  });

  it('enforces rolling window limit and respects notifyRateLimited pause', async () => {
    jest.useFakeTimers();
    const limiter = LlmRateLimiterService.createForTest({ maxRpm: 2, bypassInTest: false });

    await limiter.acquire(LlmProviderType.GEMINI);
    await limiter.acquire(LlmProviderType.GEMINI);

    let thirdResolved = false;
    const thirdPromise = limiter.acquire(LlmProviderType.GEMINI).then(() => {
      thirdResolved = true;
    });

    await Promise.resolve();
    expect(thirdResolved).toBe(false);

    await jest.advanceTimersByTimeAsync(60_050);
    await thirdPromise;
    expect(thirdResolved).toBe(true);

    limiter.notifyRateLimited(2_000);
    let fourthResolved = false;
    const fourthPromise = limiter.acquire(LlmProviderType.OPENROUTER).then(() => {
      fourthResolved = true;
    });

    await jest.advanceTimersByTimeAsync(1_000);
    expect(fourthResolved).toBe(false);

    await jest.advanceTimersByTimeAsync(1_100);
    await fourthPromise;
    expect(fourthResolved).toBe(true);
  });
});
