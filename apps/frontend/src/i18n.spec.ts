import { describe, expect, it } from 'vitest';
import i18n, { LANGUAGE_STORAGE_KEY, replacePathLanguage } from '@/i18n';
import { en } from '@/locales/en';
import { uk } from '@/locales/uk';

function collectLeafEntries(
  obj: Record<string, unknown>,
  prefix = '',
): Array<{ path: string; value: unknown }> {
  const entries: Array<{ path: string; value: unknown }> = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      entries.push(...collectLeafEntries(value as Record<string, unknown>, path));
    } else {
      entries.push({ path, value });
    }
  }
  return entries;
}

describe('i18n setup', () => {
  it('has matching keys and non-empty strings across en and uk locales', () => {
    const enLeaves = collectLeafEntries(en as unknown as Record<string, unknown>);
    const ukLeaves = collectLeafEntries(uk as unknown as Record<string, unknown>);

    const enPaths = enLeaves.map((entry) => entry.path);
    const ukPathsWithoutExtraPlurals = ukLeaves
      .map((entry) => entry.path)
      .filter(
        (path) =>
          path !== 'knowledgeBase.upload.uploadFiles_few' &&
          path !== 'knowledgeBase.upload.uploadFiles_many',
      );

    expect(ukPathsWithoutExtraPlurals).toEqual(enPaths);

    for (const entry of [...enLeaves, ...ukLeaves]) {
      expect(typeof entry.value).toBe('string');
      expect((entry.value as string).trim().length).toBeGreaterThan(0);
    }
  });

  it('resolves English and Ukrainian plural forms via i18next', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 1 })).toBe('Upload 1 Document');
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 2 })).toBe('Upload 2 Documents');

    await i18n.changeLanguage('uk');
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 1 })).toBe('Завантажити 1 документ');
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 2 })).toBe(
      'Завантажити 2 документи',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 4 })).toBe(
      'Завантажити 4 документи',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 5 })).toBe(
      'Завантажити 5 документів',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 11 })).toBe(
      'Завантажити 11 документів',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 21 })).toBe(
      'Завантажити 21 документ',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 22 })).toBe(
      'Завантажити 22 документи',
    );
    expect(i18n.t('knowledgeBase.upload.uploadFiles', { count: 25 })).toBe(
      'Завантажити 25 документів',
    );
  });

  it('rewrites URL paths for /en and /uk prefixes', () => {
    expect(replacePathLanguage('/en', 'uk')).toBe('/uk');
    expect(replacePathLanguage('/en/sign-in', 'uk')).toBe('/uk/sign-in');
    expect(replacePathLanguage('/uk/admin', 'en')).toBe('/en/admin');
    expect(replacePathLanguage('/', 'uk')).toBe('/uk');
    expect(replacePathLanguage('/sign-in', 'uk')).toBe('/uk/sign-in');
  });

  it('persists language in localStorage and updates html lang and document title', async () => {
    await i18n.changeLanguage('uk');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('uk');
    expect(document.documentElement.lang).toBe('uk');
    expect(document.title).toBe(uk.meta.documentTitle);

    await i18n.changeLanguage('en');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe(en.meta.documentTitle);
  });
});
