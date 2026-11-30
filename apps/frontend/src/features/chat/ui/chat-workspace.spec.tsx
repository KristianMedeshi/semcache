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
  DialogMessageResponseDto,
  DialogResponseDto,
  UserResponseDto,
} from '@semcache/shared-dtos';
import { ChatMessageRole, UserRole } from '@semcache/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as chatClient from '@/features/chat/api/chat.client';
import { ChatWorkspace } from '@/features/chat/ui/chat-workspace';
import i18n, { LANGUAGE_STORAGE_KEY } from '@/i18n';
import { uk } from '@/locales/uk';
import { createAppQueryClient } from '@/shared/api/query-client';

vi.mock('@/features/chat/api/chat.client', () => ({
  listDialogs: vi.fn(),
  createDialog: vi.fn(),
  updateDialog: vi.fn(),
  deleteDialog: vi.fn(),
  deleteAllDialogs: vi.fn(),
  getDialogMessages: vi.fn(),
  sendDialogMessage: vi.fn(),
  editDialogMessage: vi.fn(),
  streamDialogMessage: vi.fn(),
  streamEditDialogMessage: vi.fn(),
}));

const testUser: UserResponseDto = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'customer@example.com',
  role: UserRole.CUSTOMER,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderChatWorkspace(routeDialogId?: string) {
  const client = createAppQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <ChatWorkspace user={testUser} routeDialogId={routeDialogId} />
    </QueryClientProvider>,
  );
}

describe('ChatWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('displays Telecom Assistant welcome state and all 6 suggestion cards, sending a question without exposing internal cache/LLM metrics', async () => {
    const user = userEvent.setup();
    const createdDialog: DialogResponseDto = {
      id: '22222222-2222-4222-8222-222222222222',
      userId: testUser.id,
      title: 'New Conversation',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const userMsg: DialogMessageResponseDto = {
      id: 'm-1',
      dialogId: createdDialog.id,
      role: ChatMessageRole.USER,
      content: 'How do I activate my eSIM?',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    };
    const assistantMsg: DialogMessageResponseDto = {
      id: 'm-2',
      dialogId: createdDialog.id,
      role: ChatMessageRole.ASSISTANT,
      content:
        '### eSIM Activation Steps\n\n1. Open **Settings > Cellular**.\n2. Scan your QR code.',
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      latencyMs: 180,
      usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
      createdAt: '2026-01-01T00:00:02.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([]);
    vi.mocked(chatClient.createDialog).mockResolvedValueOnce(createdDialog);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    vi.mocked(chatClient.streamDialogMessage).mockImplementationOnce(
      async (_dialogId, _dto, callbacks) => {
        callbacks?.onUserMessage?.(userMsg);
        callbacks?.onDelta?.('### eSIM Activation Steps\n\n', '### eSIM Activation Steps\n\n');
        callbacks?.onDelta?.(
          '1. Open **Settings > Cellular**.\n2. Scan your QR code.',
          assistantMsg.content,
        );
        const turn = {
          dialog: { ...createdDialog, title: 'How do I activate my eSIM?' },
          userMessage: userMsg,
          assistantMessage: assistantMsg,
        };
        callbacks?.onDone?.(turn);
        return turn;
      },
    );

    renderChatWorkspace();

    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();
    expect(screen.getByText('Telecom Assistant')).toBeVisible();
    expect(
      screen.getByText('What mobile plans, offers and discounts are available?'),
    ).toBeVisible();
    expect(
      screen.getByText('Can you help me understand my bill or a payment issue?'),
    ).toBeVisible();
    expect(
      screen.getByText("I'm experiencing problems with my mobile network or internet."),
    ).toBeVisible();
    expect(
      screen.getByText('How can I use my mobile services while travelling abroad?'),
    ).toBeVisible();
    expect(screen.getByText('How can I manage, change or cancel my contract?')).toBeVisible();
    expect(
      screen.getByText('Is there a network outage or a problem with my connection?'),
    ).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: /how can i manage, change or cancel my contract\?/i }),
    );

    await waitFor(() => {
      expect(chatClient.streamDialogMessage).toHaveBeenCalledWith(
        createdDialog.id,
        { content: 'How can I manage, change or cancel my contract?' },
        expect.objectContaining({
          onUserMessage: expect.any(Function),
          onDelta: expect.any(Function),
        }),
      );
    });

    expect(await screen.findByText('eSIM Activation Steps')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Helpful response' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Not helpful response' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy response' })).toBeVisible();

    // Verify internal model/cache metadata is never exposed to the customer
    expect(screen.queryByText('nvidia/nemotron-3-ultra-550b-a55b:free')).not.toBeInTheDocument();
    expect(screen.queryByText('180 ms')).not.toBeInTheDocument();
    expect(screen.queryByText('30 tokens')).not.toBeInTheDocument();
  });

  it('supports Enter to send and Shift+Enter for newline in the composer', async () => {
    const user = userEvent.setup();
    const existingDialog: DialogResponseDto = {
      id: '33333333-3333-4333-8333-333333333333',
      userId: testUser.id,
      title: 'Roaming Inquiry',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([existingDialog]);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    vi.mocked(chatClient.streamDialogMessage).mockResolvedValueOnce({
      dialog: existingDialog,
      userMessage: {
        id: 'm-10',
        dialogId: existingDialog.id,
        role: ChatMessageRole.USER,
        content: 'Line 1\nLine 2',
        model: null,
        latencyMs: null,
        usage: null,
        createdAt: '2026-01-01T00:00:01.000Z',
      },
      assistantMessage: {
        id: 'm-11',
        dialogId: existingDialog.id,
        role: ChatMessageRole.ASSISTANT,
        content: 'Here is your roaming information.',
        model: 'openrouter/free',
        latencyMs: 120,
        usage: null,
        createdAt: '2026-01-01T00:00:02.000Z',
      },
    });

    renderChatWorkspace(existingDialog.id);

    expect(await screen.findByText('Roaming Inquiry')).toBeVisible();
    const input = await screen.findByLabelText('Message input');
    await user.type(input, 'Line 1{Shift>}{Enter}{/Shift}Line 2{Enter}');

    await waitFor(() => {
      expect(chatClient.streamDialogMessage).toHaveBeenCalledWith(
        existingDialog.id,
        { content: 'Line 1\nLine 2' },
        expect.objectContaining({
          onUserMessage: expect.any(Function),
          onDelta: expect.any(Function),
        }),
      );
    });
  });

  it('renames a conversation title and deletes a conversation from the sidebar', async () => {
    const user = userEvent.setup();
    const dialog: DialogResponseDto = {
      id: '44444444-4444-4444-8444-444444444444',
      userId: testUser.id,
      title: 'Billing Question',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([dialog]);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    vi.mocked(chatClient.updateDialog).mockResolvedValueOnce({
      ...dialog,
      title: 'Invoice Support',
    });
    vi.mocked(chatClient.deleteDialog).mockResolvedValueOnce({
      id: dialog.id,
      deleted: true,
    });

    renderChatWorkspace();

    expect(await screen.findByText('Billing Question')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Actions for Billing Question' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));

    const titleInput = await screen.findByLabelText('Conversation title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Invoice Support');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(chatClient.updateDialog).toHaveBeenCalledWith(dialog.id, { title: 'Invoice Support' });
    });
    expect(await screen.findByText('Invoice Support')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Actions for Invoice Support' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(await screen.findByText('Delete Conversation')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(chatClient.deleteDialog).toHaveBeenCalledWith(dialog.id);
    });
    expect(screen.queryByText('Invoice Support')).not.toBeInTheDocument();
  });

  it('deletes all activity from the sidebar footer after confirmation', async () => {
    const user = userEvent.setup();
    const dialogs: DialogResponseDto[] = [
      {
        id: '44444444-4444-4444-8444-444444444444',
        userId: testUser.id,
        title: 'Billing Question',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        userId: testUser.id,
        title: 'Roaming Help',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce(dialogs);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    vi.mocked(chatClient.deleteAllDialogs).mockResolvedValueOnce({
      deletedCount: 2,
      deleted: true,
    });

    renderChatWorkspace();

    expect(await screen.findByText('Billing Question')).toBeVisible();
    expect(screen.getByText('Roaming Help')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Customer account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete all activity' }));
    expect(await screen.findByText('Delete All Activity')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete all' }));

    await waitFor(() => {
      expect(chatClient.deleteAllDialogs).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText('Billing Question')).not.toBeInTheDocument();
    expect(screen.queryByText('Roaming Help')).not.toBeInTheDocument();
  });

  it('edits a user message to create a new branch and toggles between branches in the message graph', async () => {
    const user = userEvent.setup();
    const dialog: DialogResponseDto = {
      id: '55555555-5555-4555-8555-555555555555',
      userId: testUser.id,
      title: 'Plan Inquiry',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const originalUserMsg: DialogMessageResponseDto = {
      id: 'm-1',
      dialogId: dialog.id,
      parentMessageId: null,
      role: ChatMessageRole.USER,
      content: 'Tell me about 5G plans',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    };
    const originalAssistantMsg: DialogMessageResponseDto = {
      id: 'm-2',
      dialogId: dialog.id,
      parentMessageId: 'm-1',
      role: ChatMessageRole.ASSISTANT,
      content: 'Our 5G Unlimited plan starts at $40/month.',
      model: 'openrouter/free',
      latencyMs: 100,
      usage: null,
      createdAt: '2026-01-01T00:00:02.000Z',
    };
    const editedUserMsg: DialogMessageResponseDto = {
      id: 'm-3',
      dialogId: dialog.id,
      parentMessageId: null,
      role: ChatMessageRole.USER,
      content: 'Tell me about prepaid plans',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:03.000Z',
    };
    const editedAssistantMsg: DialogMessageResponseDto = {
      id: 'm-4',
      dialogId: dialog.id,
      parentMessageId: 'm-3',
      role: ChatMessageRole.ASSISTANT,
      content: 'Our Prepaid Starter plan is $25/month.',
      model: 'openrouter/free',
      latencyMs: 110,
      usage: null,
      createdAt: '2026-01-01T00:00:04.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([dialog]);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValueOnce([
      originalUserMsg,
      originalAssistantMsg,
    ]);
    vi.mocked(chatClient.streamEditDialogMessage).mockImplementationOnce(
      async (_dialogId, _messageId, _dto, callbacks) => {
        callbacks?.onUserMessage?.(editedUserMsg);
        callbacks?.onDelta?.(editedAssistantMsg.content, editedAssistantMsg.content);
        const turn = {
          dialog,
          userMessage: editedUserMsg,
          assistantMessage: editedAssistantMsg,
        };
        callbacks?.onDone?.(turn);
        return turn;
      },
    );

    renderChatWorkspace(dialog.id);

    expect(await screen.findByText('Tell me about 5G plans')).toBeVisible();
    expect(
      screen.getAllByText('Our 5G Unlimited plan starts at $40/month.').length,
    ).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    const editTextarea = screen.getByLabelText('Edit message');
    await user.clear(editTextarea);
    await user.type(editTextarea, 'Tell me about prepaid plans');
    await user.click(screen.getByRole('button', { name: 'Save & Submit' }));

    await waitFor(() => {
      expect(chatClient.streamEditDialogMessage).toHaveBeenCalledWith(
        dialog.id,
        'm-1',
        { content: 'Tell me about prepaid plans' },
        expect.any(Object),
      );
    });

    expect(
      (await screen.findAllByText('Our Prepaid Starter plan is $25/month.')).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('2 / 2')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Previous branch' }));
    expect(await screen.findByText('1 / 2')).toBeVisible();
    expect(screen.getByText('Tell me about 5G plans')).toBeVisible();
    expect(
      screen.getAllByText('Our 5G Unlimited plan starts at $40/month.').length,
    ).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: 'Next branch' }));
    expect(await screen.findByText('2 / 2')).toBeVisible();
    expect(screen.getByText('Tell me about prepaid plans')).toBeVisible();
    expect(
      screen.getAllByText('Our Prepaid Starter plan is $25/month.').length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('switches language between English and Ukrainian from the sidebar footer language dropdown and updates URL prefix', async () => {
    const user = userEvent.setup();
    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([]);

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
      component: () => <ChatWorkspace user={testUser} />,
    });
    const testRouter = createRouter({
      routeTree: rootRoute.addChildren([langRoute]),
      history: createMemoryHistory({ initialEntries: ['/en'] }),
    });

    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={testRouter} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Customer account menu' }));
    await user.hover(await screen.findByRole('menuitem', { name: 'Language' }));
    const ukMenuItem = await screen.findByRole('menuitem', { name: 'Українська' });
    ukMenuItem.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText(uk.chat.welcome.heading)).toBeVisible();
    expect(screen.getByText(uk.chat.header.title)).toBeVisible();
    expect(screen.getByText(uk.chat.suggestions.plans.prompt)).toBeVisible();
    expect(screen.getByText(uk.chat.sidebar.newConversation)).toBeVisible();
    expect(screen.getByPlaceholderText(uk.chat.composer.placeholder)).toBeVisible();
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('uk');
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe('/uk');
    });

    await user.click(screen.getByRole('button', { name: uk.chat.accountFooter.menuAriaLabel }));
    await user.hover(await screen.findByRole('menuitem', { name: uk.common.language }));
    const enMenuItem = await screen.findByRole('menuitem', { name: 'English' });
    enMenuItem.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe('/en');
    });
  });

  function renderWithDialogRouter(initialEntry: string) {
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
    const langIndexRoute = createRoute({
      getParentRoute: () => langRoute,
      path: '/',
      component: () => <ChatWorkspace user={testUser} />,
    });
    const langDialogRoute = createRoute({
      getParentRoute: () => langRoute,
      path: '/$dialogId',
      component: () => {
        const { dialogId } = langDialogRoute.useParams();
        return <ChatWorkspace user={testUser} routeDialogId={dialogId} />;
      },
    });
    const testRouter = createRouter({
      routeTree: rootRoute.addChildren([
        langRoute.addChildren([langIndexRoute, langDialogRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
    });

    const view = render(
      <QueryClientProvider client={client}>
        <RouterProvider router={testRouter} />
      </QueryClientProvider>,
    );

    return { ...view, testRouter };
  }

  it('shows suggestions page by default at /$lang even with existing dialogs, and creates a dialog with UUID in URL on first message', async () => {
    const user = userEvent.setup();
    const existingDialog: DialogResponseDto = {
      id: '22222222-2222-4222-8222-222222222222',
      userId: testUser.id,
      title: 'Previous Dialog',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const createdDialog: DialogResponseDto = {
      id: '66666666-6666-4666-8666-666666666666',
      userId: testUser.id,
      title: 'New Conversation',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const userMsg: DialogMessageResponseDto = {
      id: 'm-first-1',
      dialogId: createdDialog.id,
      parentMessageId: null,
      role: ChatMessageRole.USER,
      content: 'What mobile plans, offers and discounts are available?',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    };
    const assistantMsg: DialogMessageResponseDto = {
      id: 'm-first-2',
      dialogId: createdDialog.id,
      parentMessageId: userMsg.id,
      role: ChatMessageRole.ASSISTANT,
      content: 'Here are our current mobile plans.',
      model: 'openrouter/free',
      latencyMs: 90,
      usage: null,
      createdAt: '2026-01-01T00:00:02.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([existingDialog]);
    vi.mocked(chatClient.createDialog).mockResolvedValueOnce(createdDialog);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    vi.mocked(chatClient.streamDialogMessage).mockImplementationOnce(
      async (_dialogId, _dto, callbacks) => {
        callbacks?.onUserMessage?.(userMsg);
        callbacks?.onDelta?.(assistantMsg.content, assistantMsg.content);
        const turn = {
          dialog: { ...createdDialog, title: userMsg.content },
          userMessage: userMsg,
          assistantMessage: assistantMsg,
        };
        callbacks?.onDone?.(turn);
        return turn;
      },
    );

    const { testRouter } = renderWithDialogRouter('/en');

    // Shows suggestions page by default and stays on /en without redirecting to existingDialog
    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();
    expect(await screen.findByText('Previous Dialog')).toBeVisible();
    expect(testRouter.state.location.pathname).toBe('/en');
    expect(chatClient.createDialog).not.toHaveBeenCalled();

    // Clicking a suggestion creates the dialog, appends its ID to the URL, and streams the message
    await user.click(
      screen.getByRole('button', {
        name: /what mobile plans, offers and discounts are available\?/i,
      }),
    );

    await waitFor(() => {
      expect(chatClient.createDialog).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/en/${createdDialog.id}`);
    });
    expect(
      (await screen.findAllByText('Here are our current mobile plans.')).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('redirects to suggestions page without creating a dialog on New Conversation, creates dialog on first message, and handles language switch & deletion', async () => {
    const user = userEvent.setup();
    const dialog1: DialogResponseDto = {
      id: '22222222-2222-4222-8222-222222222222',
      userId: testUser.id,
      title: 'First Dialog',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const dialog2: DialogResponseDto = {
      id: '33333333-3333-4333-8333-333333333333',
      userId: testUser.id,
      title: 'Second Dialog',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const createdDialog: DialogResponseDto = {
      id: '44444444-4444-4444-8444-444444444444',
      userId: testUser.id,
      title: 'New Conversation',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const firstUserMsg: DialogMessageResponseDto = {
      id: 'm-new-1',
      dialogId: createdDialog.id,
      parentMessageId: null,
      role: ChatMessageRole.USER,
      content: 'Hello support',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    };
    const firstAssistantMsg: DialogMessageResponseDto = {
      id: 'm-new-2',
      dialogId: createdDialog.id,
      parentMessageId: firstUserMsg.id,
      role: ChatMessageRole.ASSISTANT,
      content: 'How can I help?',
      model: 'openrouter/free',
      latencyMs: 80,
      usage: null,
      createdAt: '2026-01-01T00:00:02.000Z',
    };

    vi.mocked(chatClient.listDialogs).mockResolvedValue([dialog1, dialog2]);
    vi.mocked(chatClient.getDialogMessages).mockImplementation(async (dialogId) => {
      if (dialogId === dialog2.id) {
        return [
          {
            id: 'm-dialog2',
            dialogId: dialog2.id,
            parentMessageId: null,
            role: ChatMessageRole.USER,
            content: 'Reloaded second dialog message',
            model: null,
            latencyMs: null,
            usage: null,
            createdAt: '2026-01-01T00:00:01.000Z',
          },
        ];
      }
      return [];
    });
    vi.mocked(chatClient.createDialog).mockResolvedValueOnce(createdDialog);
    vi.mocked(chatClient.streamDialogMessage).mockImplementationOnce(
      async (_dialogId, _dto, callbacks) => {
        callbacks?.onUserMessage?.(firstUserMsg);
        callbacks?.onDelta?.(firstAssistantMsg.content, firstAssistantMsg.content);
        const turn = {
          dialog: createdDialog,
          userMessage: firstUserMsg,
          assistantMessage: firstAssistantMsg,
        };
        callbacks?.onDone?.(turn);
        return turn;
      },
    );
    vi.mocked(chatClient.deleteDialog).mockResolvedValueOnce({
      id: createdDialog.id,
      deleted: true,
    });

    const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '');

    const { testRouter } = renderWithDialogRouter(`/en/${dialog2.id}`);

    // Reloading directly at /en/<dialog2-uuid> preserves dialog2 instead of falling back to dialog1
    expect(await screen.findByText('Reloaded second dialog message')).toBeVisible();
    expect(testRouter.state.location.pathname).toBe(`/en/${dialog2.id}`);

    // Switching language preserves the dialog UUID suffix
    await user.click(screen.getByRole('button', { name: 'Customer account menu' }));
    await user.hover(await screen.findByRole('menuitem', { name: 'Language' }));
    const ukMenuItem = await screen.findByRole('menuitem', { name: 'Українська' });
    ukMenuItem.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${dialog2.id}`);
    });

    // Selecting dialog1 updates the URL to /uk/<dialog1-uuid>
    await user.click(screen.getByText('First Dialog'));
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${dialog1.id}`);
    });

    // Clicking New Conversation redirects to /uk with suggestions and does NOT create a dialog
    await user.click(screen.getByRole('button', { name: uk.chat.sidebar.newConversation }));
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe('/uk');
    });
    expect(chatClient.createDialog).not.toHaveBeenCalled();
    expect(await screen.findByText(uk.chat.welcome.heading)).toBeVisible();

    // Sending the first message creates a dialog and appends its UUID to /uk/<created-uuid>
    const input = screen.getByLabelText(uk.chat.composer.messageInputAriaLabel);
    await user.type(input, 'Hello support{Enter}');

    await waitFor(() => {
      expect(chatClient.createDialog).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${createdDialog.id}`);
    });
    expect((await screen.findAllByText('How can I help?')).length).toBeGreaterThanOrEqual(1);

    // Deleting the active conversation updates the URL to /uk/<dialog1-uuid> without false access-denied toast
    await user.click(
      screen.getByRole('button', { name: `Дії для «${createdDialog.title}»` }),
    );
    await user.click(await screen.findByRole('menuitem', { name: uk.chat.sidebar.delete }));
    await user.click(await screen.findByRole('button', { name: uk.common.delete }));

    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${dialog1.id}`);
    });
    expect(toastErrorSpy).not.toHaveBeenCalled();
    toastErrorSpy.mockRestore();
  });

  it('blocks unauthorized access to another customer dialog UUID and redirects to /$lang', async () => {
    const ownedDialog: DialogResponseDto = {
      id: '22222222-2222-4222-8222-222222222222',
      userId: testUser.id,
      title: 'My Owned Dialog',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const foreignDialogId = '99999999-9999-4999-8999-999999999999';

    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([ownedDialog]);
    vi.mocked(chatClient.getDialogMessages).mockResolvedValue([]);
    const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '');

    const { testRouter } = renderWithDialogRouter(`/en/${foreignDialogId}`);

    await waitFor(() => {
      expect(toastErrorSpy).toHaveBeenCalledWith(
        "This conversation is unavailable or you don't have access to it.",
      );
    });
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe('/en');
    });
    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();
    expect(chatClient.getDialogMessages).not.toHaveBeenCalledWith(foreignDialogId);
    toastErrorSpy.mockRestore();
  });
});
