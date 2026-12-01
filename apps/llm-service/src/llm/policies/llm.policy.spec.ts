import { UserRole } from '@semcache/shared-types';
import { LlmPolicy } from './llm.policy';

describe('LlmPolicy', () => {
  let policy: LlmPolicy;

  beforeEach(() => {
    policy = new LlmPolicy();
  });

  it('allows internal completion and streaming operations', () => {
    expect(policy.generateCompletion(null)).toBe(true);
    expect(policy.streamCompletion(null)).toBe(true);
  });

  it('permits only free OpenRouter models', () => {
    expect(policy.useModel(null, undefined)).toBe(true);
    expect(policy.useModel(null, 'openrouter/free')).toBe(true);
    expect(policy.useModel(null, 'nvidia/nemotron-3-ultra-550b-a55b:free')).toBe(true);
    expect(policy.useModel(null, 'openai/gpt-4o')).toBe(false);
  });

  it('restricts provider management to ADMIN users', () => {
    expect(policy.manageProviders(null)).toBe(false);
    expect(
      policy.manageProviders({
        id: 'u-1',
        email: 'customer@example.com',
        role: UserRole.CUSTOMER,
        sessionId: 's-1',
      }),
    ).toBe(false);
    expect(
      policy.manageProviders({
        id: 'u-2',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
        sessionId: 's-2',
      }),
    ).toBe(true);
  });
});
