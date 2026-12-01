import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type {
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  UserResponseDto,
} from '@semcache/shared-dtos';
import { LlmProviderType, UserRole } from '@semcache/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authHooks from '@/features/auth/model/use-auth';
import * as llmProvidersClient from '@/features/llm-providers/api/llm-providers.client';
import i18n from '@/i18n';
import { uk } from '@/locales/uk';
import { LlmProvidersPage } from '@/pages/llm-providers/ui/llm-providers-page';
import { createAppQueryClient } from '@/shared/api/query-client';

vi.mock('@/features/auth/model/use-auth', () => ({
  useCurrentUserQuery: vi.fn(),
}));

vi.mock('@/features/llm-providers/api/llm-providers.client', () => ({
  listLlmProviders: vi.fn(),
  createLlmProvider: vi.fn(),
  updateLlmProvider: vi.fn(),
  deleteLlmProvider: vi.fn(),
  replaceLlmProviderApiKey: vi.fn(),
  testLlmProviderConnectivity: vi.fn(),
  createLlmModel: vi.fn(),
  updateLlmModel: vi.fn(),
  deleteLlmModel: vi.fn(),
  getLlmRoutingConfig: vi.fn(),
  updateLlmRoutingConfig: vi.fn(),
}));

const adminUser: UserResponseDto = {
  id: 'admin-1',
  email: 'operator@semcache.telecom',
  role: UserRole.ADMIN,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const customerUser: UserResponseDto = {
  ...adminUser,
  id: 'customer-1',
  email: 'customer@example.com',
  role: UserRole.CUSTOMER,
};

const sampleProviders: LlmProviderResponseDto[] = [
  {
    id: 'prov-or',
    name: 'OpenRouter Primary',
    type: LlmProviderType.OPENROUTER,
    baseUrl: null,
    enabled: true,
    timeoutMs: 180_000,
    hasApiKey: true,
    apiKeyUpdatedAt: '2026-01-01T00:00:00.000Z',
    models: [
      {
        id: 'model-or-free',
        providerId: 'prov-or',
        modelId: 'openrouter/free',
        displayName: 'OpenRouter Free',
        enabled: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prov-gemini',
    name: 'Google Gemini',
    type: LlmProviderType.GEMINI,
    baseUrl: null,
    enabled: true,
    timeoutMs: 120_000,
    hasApiKey: true,
    apiKeyUpdatedAt: '2026-01-02T00:00:00.000Z',
    models: [
      {
        id: 'model-gemini-flash',
        providerId: 'prov-gemini',
        modelId: 'gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        enabled: true,
        createdAt: '2026-01-02T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ],
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

const sampleRouting: LlmRoutingConfigResponseDto = {
  id: 'default',
  activeProviderId: 'prov-or',
  activeModelId: 'model-or-free',
  fallbackProviderId: 'prov-gemini',
  fallbackModelId: 'model-gemini-flash',
  updatedBy: adminUser.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderLlmProvidersPage(initialPath = '/en/admin/llm-providers') {
  const queryClient = createAppQueryClient();
  const rootRoute = createRootRoute({ component: Outlet });
  const langRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '$lang',
    beforeLoad: async ({ params }) => {
      await i18n.changeLanguage(params.lang === 'uk' ? 'uk' : 'en');
    },
    component: Outlet,
  });
  const llmProvidersRoute = createRoute({
    getParentRoute: () => langRoute,
    path: '/admin/llm-providers',
    component: LlmProvidersPage,
  });
  const adminRoute = createRoute({
    getParentRoute: () => langRoute,
    path: '/admin',
    component: () => <div>Admin Page</div>,
  });
  const kbRoute = createRoute({
    getParentRoute: () => langRoute,
    path: '/knowledge-base',
    component: () => <div>KB Page</div>,
  });
  const chatRoute = createRoute({
    getParentRoute: () => langRoute,
    path: '/',
    component: () => <div>Chat Page</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      langRoute.addChildren([llmProvidersRoute, adminRoute, kbRoute, chatRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('LlmProvidersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authHooks.useCurrentUserQuery).mockReturnValue({
      data: adminUser,
      isLoading: false,
    } as never);
    vi.mocked(llmProvidersClient.listLlmProviders).mockResolvedValue(sampleProviders);
    vi.mocked(llmProvidersClient.getLlmRoutingConfig).mockResolvedValue(sampleRouting);
  });

  it('denies access to non-admin users', async () => {
    vi.mocked(authHooks.useCurrentUserQuery).mockReturnValue({
      data: customerUser,
      isLoading: false,
    } as never);

    renderLlmProvidersPage();
    expect(
      await screen.findByText('Only administrators can manage LLM providers and credentials.'),
    ).toBeInTheDocument();
  });

  it('renders providers, models, credential status without exposing keys, and tests connectivity', async () => {
    vi.mocked(llmProvidersClient.testLlmProviderConnectivity).mockResolvedValueOnce({
      ok: true,
      providerId: 'prov-or',
      providerType: LlmProviderType.OPENROUTER,
      modelId: 'openrouter/free',
      latencyMs: 120,
      message: 'Connection succeeded',
    });

    const user = userEvent.setup();
    renderLlmProvidersPage();

    expect((await screen.findAllByText('OpenRouter Primary')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Google Gemini').length).toBeGreaterThan(0);
    expect(screen.getAllByText('API Key Stored (Encrypted)')).toHaveLength(2);
    expect(screen.getAllByText('openrouter/free').length).toBeGreaterThan(0);
    expect(screen.getAllByText('gemini-2.5-flash').length).toBeGreaterThan(0);

    const testButtons = screen.getAllByRole('button', { name: /Test Connection/i });
    await user.click(testButtons[0]);

    await waitFor(() => {
      expect(llmProvidersClient.testLlmProviderConnectivity).toHaveBeenCalledWith(
        'prov-or',
        undefined,
      );
    });
    expect(await screen.findByText(/Connection succeeded/)).toBeInTheDocument();
  });

  it('replaces an API key without retrieving the existing key and updates active routing', async () => {
    vi.mocked(llmProvidersClient.replaceLlmProviderApiKey).mockResolvedValueOnce(
      sampleProviders[1],
    );
    vi.mocked(llmProvidersClient.updateLlmRoutingConfig).mockResolvedValueOnce({
      ...sampleRouting,
      activeProviderId: 'prov-gemini',
      activeModelId: 'model-gemini-flash',
      fallbackProviderId: null,
      fallbackModelId: null,
    });

    const user = userEvent.setup();
    renderLlmProvidersPage();

    expect((await screen.findAllByText('OpenRouter Primary')).length).toBeGreaterThan(0);

    const replaceButtons = screen.getAllByRole('button', { name: /Replace API Key/i });
    await user.click(replaceButtons[1]);

    const keyInput = await screen.findByLabelText('New API Key');
    expect(keyInput).toHaveAttribute('type', 'password');
    await user.type(keyInput, 'AIzaSyReplacementSecret');
    await user.click(screen.getByRole('button', { name: 'Replace Key' }));

    await waitFor(() => {
      expect(llmProvidersClient.replaceLlmProviderApiKey).toHaveBeenCalledWith('prov-gemini', {
        apiKey: 'AIzaSyReplacementSecret',
      });
    });

    const activeProviderSelect = screen.getByLabelText('Active Provider');
    await user.selectOptions(activeProviderSelect, 'prov-gemini');
    const fallbackProviderSelect = screen.getByLabelText('Fallback Provider (optional)');
    await user.selectOptions(fallbackProviderSelect, '');

    await user.click(screen.getByRole('button', { name: 'Apply Routing' }));

    await waitFor(() => {
      expect(llmProvidersClient.updateLlmRoutingConfig).toHaveBeenCalledWith({
        activeProviderId: 'prov-gemini',
        activeModelId: 'model-gemini-flash',
        fallbackProviderId: null,
        fallbackModelId: null,
      });
    });
  });

  it('renders LlmProvidersPage in Ukrainian when visiting /uk/admin/llm-providers', async () => {
    renderLlmProvidersPage('/uk/admin/llm-providers');
    expect(await screen.findByText(uk.llmProviders.pageTitle)).toBeInTheDocument();
    expect(screen.getByText(uk.llmProviders.routing.title)).toBeInTheDocument();
  });
});
