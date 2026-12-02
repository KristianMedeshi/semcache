import { LlmRpmLimiter } from './llm-rate-limiter.util';

describe('LlmRpmLimiter', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('clamps maxRpm to [1, 1000]', () => {
    expect(new LlmRpmLimiter(1500).getMaxRpm()).toBe(1000);
    expect(new LlmRpmLimiter(0).getMaxRpm()).toBe(1);
    expect(new LlmRpmLimiter(900).getMaxRpm()).toBe(900);
  });

  it('refunds cache-hit slots and enforces rolling window cap', async () => {
    jest.useFakeTimers();
    const limiter = new LlmRpmLimiter(2);

    const s1 = await limiter.acquire();
    const s2 = await limiter.acquire();

    // Refunding s1 frees a slot immediately for the next request
    limiter.refund(s1);
    const s3 = await limiter.acquire();
    expect(s3.id).toBeGreaterThan(s2.id);

    // Window is now full (s2 + s3); 4th request must wait ~60s
    let fourthDone = false;
    const fourthPromise = limiter.acquire().then((slot) => {
      fourthDone = true;
      return slot;
    });

    await Promise.resolve();
    expect(fourthDone).toBe(false);

    await jest.advanceTimersByTimeAsync(60_050);
    await fourthPromise;
    expect(fourthDone).toBe(true);
  });

  it('pauses all workers when pauseFor is called and aborts on AbortSignal', async () => {
    jest.useFakeTimers();
    const limiter = new LlmRpmLimiter(900);
    limiter.pauseFor(3_000);

    let acquired = false;
    const p = limiter.acquire().then(() => {
      acquired = true;
    });
    await jest.advanceTimersByTimeAsync(1_500);
    expect(acquired).toBe(false);

    await jest.advanceTimersByTimeAsync(1_600);
    await p;
    expect(acquired).toBe(true);

    const controller = new AbortController();
    controller.abort();
    await expect(limiter.acquire(controller.signal)).rejects.toThrow('Aborted');
  });
});
