import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, vi } from 'vitest';
import i18n, { LANGUAGE_STORAGE_KEY } from '@/i18n';

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

if (typeof window.scrollTo !== 'function') {
  window.scrollTo = vi.fn();
}

beforeAll(async () => {
  await i18n.loadLanguages(['en', 'uk']);
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  cleanup();
  if (typeof window !== 'undefined') {
    window.history.replaceState({}, '', '/');
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  }
  await i18n.changeLanguage('en');
});
