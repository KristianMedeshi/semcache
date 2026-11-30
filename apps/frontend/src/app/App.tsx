import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { createAppRouter } from '@/app/router';
import { getCurrentUser } from '@/features/auth/api/auth.client';
import { applyThemeToDocument, useTheme } from '@/features/theme/model/ui.store';
import { LANGUAGE_STORAGE_KEY, applyLanguageToDocument, resolveLanguage } from '@/i18n';
import { onUnauthorizedResponse } from '@/shared/api/api-client';
import { queryClient, queryKeys } from '@/shared/api/query-client';

const appRouter = createAppRouter({
  queryClient,
  getAuthUser: () =>
    queryClient.query({
      queryKey: queryKeys.auth.me(),
      queryFn: getCurrentUser,
      staleTime: 'static',
    }),
});

export interface AppProps {
  router?: ReturnType<typeof createAppRouter>;
}

export function App({ router = appRouter }: AppProps) {
  const { theme } = useTheme();
  const { i18n } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  useEffect(() => {
    applyLanguageToDocument(activeLanguage);
  }, [activeLanguage]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_STORAGE_KEY || !event.newValue) {
        return;
      }
      const nextLanguage = resolveLanguage(event.newValue);
      void i18n.changeLanguage(nextLanguage);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [i18n]);

  useEffect(() => {
    applyThemeToDocument(theme);

    if (
      theme !== 'system' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyThemeToDocument('system');
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  useEffect(() => {
    return onUnauthorizedResponse(() => {
      queryClient.setQueryData(queryKeys.auth.me(), null);
      queryClient.removeQueries({ queryKey: queryKeys.users.all });
      queryClient.removeQueries({ queryKey: queryKeys.dialogs.all });
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export default App;
