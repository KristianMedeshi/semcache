import type { DialogMessageResponseDto, DialogResponseDto } from '@semcache/shared-dtos';
import { ChatMessageRole } from '@semcache/shared-types';
import { useParams } from '@tanstack/react-router';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as chatClient from '@/features/chat/api/chat.client';
import { ChatWorkspace } from '@/features/chat/ui/chat-workspace';
import i18n, { LANGUAGE_STORAGE_KEY } from '@/i18n';
import { uk } from '@/locales/uk';
import { TEST_CUSTOMER_USER, renderWithLangRouter } from '@/shared/test/render-with-router';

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

const testUser = {
  ...TEST_CUSTOMER_USER,
  id: '11111111-1111-4111-8111-111111111111',
};

function DialogRouteView() {
  const { dialogId } = useParams({ strict: false }) as { dialogId?: string };
  return <ChatWorkspace user={testUser} routeDialogId={dialogId} />;
}

function renderWithDialogRouter(initialEntry: string) {
  return renderWithLangRouter({
    initialPath: initialEntry,
    routes: [
      { path: '/', component: () => <ChatWorkspace user={testUser} /> },
      {
        path: '/$dialogId',
        component: DialogRouteView,
      },
    ],
  });
}

describe('ChatWorkspace routing and i18n', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    await i18n.changeLanguage('en');
  });

  it('switches language between English and Ukrainian from the sidebar footer language dropdown and updates URL prefix', async () => {
    const user = userEvent.setup();
    vi.mocked(chatClient.listDialogs).mockResolvedValueOnce([]);

    const { router: testRouter } = renderWithDialogRouter('/en');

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

    const { router: testRouter } = renderWithDialogRouter('/en');

    expect(await screen.findByText('Hello! Welcome to SemCache Support.')).toBeVisible();
    expect(await screen.findByText('Previous Dialog')).toBeVisible();
    expect(testRouter.state.location.pathname).toBe('/en');
    expect(chatClient.createDialog).not.toHaveBeenCalled();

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

    const { router: testRouter } = renderWithDialogRouter(`/en/${dialog2.id}`);

    expect(await screen.findByText('Reloaded second dialog message')).toBeVisible();
    expect(testRouter.state.location.pathname).toBe(`/en/${dialog2.id}`);

    await user.click(screen.getByRole('button', { name: 'Customer account menu' }));
    await user.hover(await screen.findByRole('menuitem', { name: 'Language' }));
    const ukMenuItem = await screen.findByRole('menuitem', { name: 'Українська' });
    ukMenuItem.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${dialog2.id}`);
    });

    await user.click(screen.getByText('First Dialog'));
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${dialog1.id}`);
    });

    await user.click(screen.getByRole('button', { name: uk.chat.sidebar.newConversation }));
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe('/uk');
    });
    expect(chatClient.createDialog).not.toHaveBeenCalled();
    expect(await screen.findByText(uk.chat.welcome.heading)).toBeVisible();

    const input = screen.getByLabelText(uk.chat.composer.messageInputAriaLabel);
    await user.type(input, 'Hello support{Enter}');

    await waitFor(() => {
      expect(chatClient.createDialog).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(testRouter.state.location.pathname).toBe(`/uk/${createdDialog.id}`);
    });
    expect((await screen.findAllByText('How can I help?')).length).toBeGreaterThanOrEqual(1);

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

    const { router: testRouter } = renderWithDialogRouter(`/en/${foreignDialogId}`);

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
