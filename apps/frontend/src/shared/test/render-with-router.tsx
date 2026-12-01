import type { UserResponseDto } from '@semcache/shared-dtos';
import { UserRole } from '@semcache/shared-types';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import i18n from '@/i18n';
import { createAppQueryClient } from '@/shared/api/query-client';

export const TEST_ADMIN_USER: UserResponseDto = {
  id: 'admin-1',
  email: 'operator@semcache.telecom',
  role: UserRole.ADMIN,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const TEST_CUSTOMER_USER: UserResponseDto = {
  ...TEST_ADMIN_USER,
  id: 'customer-1',
  email: 'customer@example.com',
  role: UserRole.CUSTOMER,
};

export interface LangChildRouteDef {
  path: string;
  component: () => ReactNode;
}

export function renderWithLangRouter({
  initialPath,
  routes,
  withToaster = false,
}: {
  initialPath: string;
  routes: LangChildRouteDef[];
  withToaster?: boolean;
}) {
  const client = createAppQueryClient();
  const rootRoute = createRootRoute({ component: Outlet });
  const langRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '$lang',
    beforeLoad: async ({ params }) => {
      if (params.lang === 'en' || params.lang === 'uk') {
        await i18n.changeLanguage(params.lang);
      }
    },
    component: Outlet,
  });

  const childRoutes = routes.map((routeDef) =>
    createRoute({
      getParentRoute: () => langRoute,
      path: routeDef.path,
      component: routeDef.component,
    }),
  );

  const router = createRouter({
    routeTree: rootRoute.addChildren([langRoute.addChildren(childRoutes)]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  const view = render(
    <QueryClientProvider client={client}>
      {withToaster ? <Toaster /> : null}
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { ...view, router };
}
