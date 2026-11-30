import { enUS as enUSLocale, uk as ukLocale, type Locale } from 'date-fns/locale';
import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import resourcesToBackend from 'i18next-resources-to-backend';
import { initReactI18next } from 'react-i18next';

export const SUPPORTED_LANGUAGES = ['en', 'uk'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_STORAGE_KEY = 'semcache-language';

export function isSupportedLanguage(value: string | undefined): value is SupportedLanguage {
  return value === 'en' || value === 'uk';
}

export function resolveLanguage(language?: string): SupportedLanguage {
  if (language?.toLowerCase().startsWith('uk')) {
    return 'uk';
  }
  return 'en';
}

export function replacePathLanguage(pathname: string, nextLanguage: SupportedLanguage): string {
  if (/^\/(en|uk)(?=\/|$)/.test(pathname)) {
    return pathname.replace(/^\/(en|uk)(?=\/|$)/, `/${nextLanguage}`);
  }
  if (pathname === '/' || pathname === '') {
    return `/${nextLanguage}`;
  }
  return `/${nextLanguage}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

export function getBcp47Locale(language?: string): string {
  return resolveLanguage(language) === 'uk' ? 'uk-UA' : 'en-US';
}

export function getDateFnsLocale(language?: string): Locale {
  return resolveLanguage(language) === 'uk' ? ukLocale : enUSLocale;
}

export function applyLanguageToDocument(language?: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  const resolved = resolveLanguage(language);
  document.documentElement.lang = resolved;
  if (i18n.isInitialized && i18n.hasLoadedNamespace('translation')) {
    document.title = i18n.t('meta.documentTitle');
  }
}

void i18n
  .use(LanguageDetector)
  .use(
    resourcesToBackend((language: string) =>
      import(`./locales/${language}.ts`).then(
        (module: Record<string, unknown>) => module[language],
      ),
    ),
  )
  .use(initReactI18next)
  .init({
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES,
    load: 'languageOnly',
    defaultNS: 'translation',
    returnNull: false,
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['path', 'localStorage', 'navigator'],
      lookupFromPathIndex: 0,
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
    },
  });

i18n.on('languageChanged', (lng) => {
  applyLanguageToDocument(lng);
});

i18n.on('initialized', () => {
  applyLanguageToDocument(i18n.resolvedLanguage ?? i18n.language);
});

export default i18n;
