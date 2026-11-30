import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { createAppRouter } from '@/app/router';
import { getCurrentUser } from '@/features/auth/api/auth.client';
import { uk } from '@/locales/uk';
import { queryClient, queryKeys } from '@/shared/api/query-client';

vi.mock('@/features/auth/api/auth.client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/auth/api/auth.client')>()),
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

function createTestRouter() {
  return createAppRouter({
    queryClient,
    getAuthUser: () =>
      queryClient.query({
        queryKey: queryKeys.auth.me(),
        queryFn: getCurrentUser,
        staleTime: 'static',
      }),
  });
}

describe('App', () => {
  it('renders the SemCache Telecom portal in light mode at /en by default', async () => {
    window.history.replaceState({}, '', '/');
    render(<App router={createTestRouter()} />);

    expect(await screen.findByText('Instant support for your mobile services')).toBeVisible();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/en');
    });
  });

  it('renders HomePage in Ukrainian and sets html lang="uk" when visiting /uk', async () => {
    window.history.replaceState({}, '', '/uk');
    render(<App router={createTestRouter()} />);

    expect(await screen.findByText(uk.home.heading)).toBeVisible();
    expect(screen.getByText(uk.home.signInCta)).toBeVisible();
    expect(document.documentElement.lang).toBe('uk');
  });
});
