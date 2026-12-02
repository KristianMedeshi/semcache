import type { LlmProviderResponseDto, LlmRoutingConfigResponseDto } from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authHooks from '@/features/auth/model/use-auth';
import * as llmProvidersClient from '@/features/llm-providers/api/llm-providers.client';
import { uk } from '@/locales/uk';
import { OperatorAdminPage } from '@/pages/admin/ui/operator-admin-page';
import {
  TEST_ADMIN_USER as adminUser,
  TEST_CUSTOMER_USER as customerUser,
  renderWithLangRouter,
} from '@/shared/test/render-with-router';

vi.mock('@/features/auth/model/use-auth', () => ({
  useCurrentUserQuery: vi.fn(),
  useSignOutMutation: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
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

function renderLlmProvidersPage(initialPath = '/en/admin?section=providers') {
  return renderWithLangRouter({
    initialPath,
    withToaster: true,
    routes: [
      { path: '/admin', component: OperatorAdminPage },
      { path: '/', component: () => <div>Chat Page</div> },
    ],
  });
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
    expect(await screen.findByText('Operator Access Required')).toBeInTheDocument();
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

  it('renders LlmProviders section in Ukrainian when visiting /uk/admin?section=providers', async () => {
    renderLlmProvidersPage('/uk/admin?section=providers');
    expect(
      await screen.findByRole('heading', { name: uk.llmProviders.pageTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(uk.llmProviders.routing.title)).toBeInTheDocument();
  });
});
