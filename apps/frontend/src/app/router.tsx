import type { UserResponseDto } from '@semcache/shared-dtos';
import { UserRole } from '@semcache/shared-types';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import { RootLayout } from '@/app/root-layout';
import { type AdminSectionId, parseAdminSection } from '@/features/admin/ui/admin-sidebar';
import i18n, { isSupportedLanguage, resolveLanguage } from '@/i18n';
import { OperatorAdminPage } from '@/pages/admin/ui/operator-admin-page';
import { ForgotPasswordPage } from '@/pages/forgot-password/ui/forgot-password-page';
import { HomePage } from '@/pages/home/ui/home-page';
import { SignInPage } from '@/pages/sign-in/ui/sign-in-page';
import { SignUpPage } from '@/pages/sign-up/ui/sign-up-page';
import { queryClient } from '@/shared/api/query-client';
import {
  redirectIfAuthenticated,
  requireAuthenticatedUser,
  requireRole,
} from '@/shared/lib/route-guards';
import { isUuid } from '@/shared/lib/utils';

export interface RouterContext {
  queryClient: QueryClient;
  getAuthUser: () => Promise<UserResponseDto | null>;
}

function getPreferredLanguage() {
  return resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
}

type LangRedirectTarget =
  | '/$lang'
  | '/$lang/sign-up'
  | '/$lang/forgot-password'
  | '/$lang/admin';

function createPreferredLangRedirect(to: LangRedirectTarget) {
  return () => {
    throw redirect({ to, params: { lang: getPreferredLanguage() }, replace: true });
  };
}

async function redirectGuestBeforeLoad({
  context,
  params,
}: {
  context: RouterContext;
  params: { lang: string };
}) {
  const user = await context.getAuthUser();
  redirectIfAuthenticated(user, `/${params.lang}`);
}

function createAdminBeforeLoad(subPath: string) {
  return async ({ context, params }: { context: RouterContext; params: { lang: string } }) => {
    const user = await context.getAuthUser();
    requireRole(user, [UserRole.ADMIN], {
      signInHref: `/${params.lang}/sign-in`,
      redirectTo: `/${params.lang}${subPath}`,
      forbiddenHref: `/${params.lang}`,
    });
  };
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

const rootIndexRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: createPreferredLangRedirect('/$lang'),
});

const rootSignInRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: '/$lang/sign-in',
      params: { lang: getPreferredLanguage() },
      search: search.redirect ? { redirect: search.redirect } : {},
      replace: true,
    });
  },
});

const rootSignUpRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-up',
  beforeLoad: createPreferredLangRedirect('/$lang/sign-up'),
});

const rootForgotPasswordRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  beforeLoad: createPreferredLangRedirect('/$lang/forgot-password'),
});

const rootKnowledgeBaseRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/knowledge-base',
  beforeLoad: () => {
    throw redirect({
      to: '/$lang/admin',
      params: { lang: getPreferredLanguage() },
      search: { section: 'knowledge-base' },
      replace: true,
    });
  },
});

const rootAdminRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: createPreferredLangRedirect('/$lang/admin'),
});

const rootLlmProvidersRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/llm-providers',
  beforeLoad: () => {
    throw redirect({
      to: '/$lang/admin',
      params: { lang: getPreferredLanguage() },
      search: { section: 'providers' },
      replace: true,
    });
  },
});

const langRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '$lang',
  beforeLoad: async ({ params, location }) => {
    if (!isSupportedLanguage(params.lang)) {
      if (isUuid(params.lang) && location.pathname === `/${params.lang}`) {
        throw redirect({
          to: '/$lang/$dialogId',
          params: { lang: getPreferredLanguage(), dialogId: params.lang },
          replace: true,
        });
      }
      throw redirect({
        to: '/$lang',
        params: { lang: getPreferredLanguage() },
        replace: true,
      });
    }
    if (resolveLanguage(i18n.resolvedLanguage ?? i18n.language) !== params.lang) {
      await i18n.changeLanguage(params.lang);
    }
    return { lang: params.lang };
  },
});

const langChatLayoutRoute = createRoute({
  getParentRoute: () => langRoute,
  id: 'chat-layout',
  component: HomePage,
});

const langIndexRoute = createRoute({
  getParentRoute: () => langChatLayoutRoute,
  path: '/',
  component: () => null,
});

const langDialogRoute = createRoute({
  getParentRoute: () => langChatLayoutRoute,
  path: '/$dialogId',
  beforeLoad: async ({ context, params }) => {
    if (!isUuid(params.dialogId)) {
      throw redirect({
        to: '/$lang',
        params: { lang: params.lang },
        replace: true,
      });
    }
    const user = await context.getAuthUser();
    requireAuthenticatedUser(user, {
      signInHref: `/${params.lang}/sign-in`,
      redirectTo: `/${params.lang}/${params.dialogId}`,
    });
  },
  component: () => null,
});

const langSignInRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/sign-in',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: redirectGuestBeforeLoad,
  component: SignInPage,
});

const langSignUpRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/sign-up',
  beforeLoad: redirectGuestBeforeLoad,
  component: SignUpPage,
});

const langForgotPasswordRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/forgot-password',
  beforeLoad: redirectGuestBeforeLoad,
  component: ForgotPasswordPage,
});

const langKnowledgeBaseRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/knowledge-base',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/$lang/admin',
      params: { lang: params.lang },
      search: { section: 'knowledge-base' },
      replace: true,
    });
  },
});

const langAdminRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/admin',
  validateSearch: (search: Record<string, unknown>): { section?: AdminSectionId } => ({
    section: typeof search.section === 'string' ? parseAdminSection(search.section) : undefined,
  }),
  beforeLoad: createAdminBeforeLoad('/admin'),
  component: OperatorAdminPage,
});

const langAdminLlmProvidersRoute = createRoute({
  getParentRoute: () => langRoute,
  path: '/admin/llm-providers',
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/$lang/admin',
      params: { lang: params.lang },
      search: { section: 'providers' },
      replace: true,
    });
  },
});

const routeTree = rootRoute.addChildren([
  rootIndexRedirectRoute,
  rootSignInRedirectRoute,
  rootSignUpRedirectRoute,
  rootForgotPasswordRedirectRoute,
  rootKnowledgeBaseRedirectRoute,
  rootAdminRedirectRoute,
  rootLlmProvidersRedirectRoute,
  langRoute.addChildren([
    langChatLayoutRoute.addChildren([langIndexRoute, langDialogRoute]),
    langSignInRoute,
    langSignUpRoute,
    langForgotPasswordRoute,
    langKnowledgeBaseRoute,
    langAdminRoute,
    langAdminLlmProvidersRoute,
  ]),
]);

export function createAppRouter(context: RouterContext) {
  return createRouter({
    routeTree,
    context,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  });
}

export const router = createAppRouter({
  queryClient,
  getAuthUser: async () => null,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
