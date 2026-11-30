import { describe, expect, it } from 'vitest';
import { cn, isUuid } from '@/shared/lib/utils';

describe('cn', () => {
  it('merges conditional classes and resolves Tailwind conflicts', () => {
    const isHidden = false as boolean;
    expect(cn('px-2 py-1', isHidden && 'hidden', 'px-4')).toBe('py-1 px-4');
  });
});

describe('isUuid', () => {
  it('accepts valid RFC 4122 UUIDs in lowercase or uppercase', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('A1B2C3D4-E5F6-4789-ABCD-0123456789EF')).toBe(true);
  });

  it('rejects non-UUID strings, empty strings, null, and undefined', () => {
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('sign-in')).toBe(false);
    expect(isUuid('11111111-1111-4111-8111-11111111111')).toBe(false);
    expect(isUuid('')).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});
