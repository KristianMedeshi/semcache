import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useSignOutMutation } from '@/features/auth/model/use-auth';
import {
  type BranchSelectionsByDialog,
  applyAdjacentBranchSelection,
  removeDialogBranchSelections,
  runWithErrorToast,
  setBranchSelection,
} from '@/features/chat/model/chat-workspace.helpers';
import {
  type ActiveGraphNode,
  resolveActiveMessagePath,
} from '@/features/chat/model/message-graph';
import {
  STREAMING_ASSISTANT_MESSAGE_ID,
  useCreateDialogMutation,
  useDeleteAllDialogsMutation,
  useDeleteDialogMutation,
  useDialogMessagesQuery,
  useDialogsQuery,
  useStreamEditMessageMutation,
  useStreamMessageMutation,
  useUpdateDialogMutation,
} from '@/features/chat/model/use-chat';
import { resolveLanguage } from '@/i18n';
import { ApiError, getAuthServerError } from '@/shared/api/api-client';
import { queryKeys } from '@/shared/api/query-client';

export function useChatWorkspace(routeDialogId?: string) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const router = useRouter({ warn: false });
  const hasRouter = Boolean(router && typeof router.navigate === 'function');
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [selectedDialogId, setSelectedDialogId] = useState<string | null>(null);
  const [isNewChatPending, setIsNewChatPending] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [lastMessagesByDialog, setLastMessagesByDialog] = useState<Record<string, string>>({});
  const [selectedBranchesByDialog, setSelectedBranchesByDialog] =
    useState<BranchSelectionsByDialog>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const deletingDialogIdsRef = useRef<Set<string>>(new Set());
  const notifiedUnauthorizedDialogIdRef = useRef<string | null>(null);

  const dialogsQuery = useDialogsQuery();
  const dialogs = dialogsQuery.data ?? [];

  const isVerifyingRouteDialog = Boolean(routeDialogId) && dialogsQuery.isPending;
  const isRouteDialogOwned =
    Boolean(routeDialogId) &&
    dialogsQuery.isSuccess &&
    dialogs.some((dialog) => dialog.id === routeDialogId);
  const isRouteDialogUnauthorized =
    Boolean(routeDialogId) &&
    dialogsQuery.isSuccess &&
    !dialogs.some((dialog) => dialog.id === routeDialogId);

  const activeDialogId = routeDialogId
    ? isRouteDialogOwned
      ? routeDialogId
      : null
    : isNewChatPending
      ? null
      : (selectedDialogId ?? dialogs[0]?.id ?? null);

  const navigateToDialog = useCallback(
    (dialogId: string | null, options?: { replace?: boolean }) => {
      if (!hasRouter || !router) {
        return;
      }
      const targetPath = dialogId ? `/${lang}/${dialogId}` : `/${lang}`;
      if (router.state.location.pathname === targetPath) {
        return;
      }
      void router.navigate({ href: targetPath, replace: options?.replace ?? false });
    },
    [hasRouter, lang, router],
  );

  const messagesQuery = useDialogMessagesQuery(activeDialogId);
  const createDialogMutation = useCreateDialogMutation();
  const updateDialogMutation = useUpdateDialogMutation();
  const deleteDialogMutation = useDeleteDialogMutation();
  const deleteAllDialogsMutation = useDeleteAllDialogsMutation();
  const streamMessageMutation = useStreamMessageMutation();
  const streamEditMessageMutation = useStreamEditMessageMutation();
  const signOutMutation = useSignOutMutation();

  const isStreaming = streamMessageMutation.isPending || streamEditMessageMutation.isPending;
  const isSending =
    createDialogMutation.isPending ||
    updateDialogMutation.isPending ||
    deleteDialogMutation.isPending ||
    deleteAllDialogsMutation.isPending ||
    isStreaming;

  const activeMessages = messagesQuery.data ?? [];
  const activeBranchSelections = useMemo(
    () => (activeDialogId ? (selectedBranchesByDialog[activeDialogId] ?? {}) : {}),
    [activeDialogId, selectedBranchesByDialog],
  );

  const { nodes: activeGraphNodes, activeLeafMessageId } = useMemo(
    () => resolveActiveMessagePath(activeMessages, activeBranchSelections),
    [activeMessages, activeBranchSelections],
  );

  const hasStreamingAssistantContent = activeGraphNodes.some(
    (node) => node.message.id === STREAMING_ASSISTANT_MESSAGE_ID && node.message.content.length > 0,
  );
  const lastMessageContent = activeGraphNodes[activeGraphNodes.length - 1]?.message.content ?? '';

  useEffect(() => {
    if (!routeDialogId || isRouteDialogOwned) {
      notifiedUnauthorizedDialogIdRef.current = null;
    }
    for (const id of deletingDialogIdsRef.current) {
      if (id !== routeDialogId) {
        deletingDialogIdsRef.current.delete(id);
      }
    }
  }, [routeDialogId, isRouteDialogOwned]);

  useEffect(() => {
    if (!isRouteDialogUnauthorized || !routeDialogId) {
      return;
    }

    if (deletingDialogIdsRef.current.has(routeDialogId)) {
      notifiedUnauthorizedDialogIdRef.current = routeDialogId;
    } else if (notifiedUnauthorizedDialogIdRef.current !== routeDialogId) {
      notifiedUnauthorizedDialogIdRef.current = routeDialogId;
      toast.error(t('chat.toasts.dialogAccessDenied'));
    }

    setSelectedDialogId(null);
    navigateToDialog(null, { replace: true });
  }, [isRouteDialogUnauthorized, routeDialogId, navigateToDialog, t]);

  useEffect(() => {
    if (
      !activeDialogId ||
      !messagesQuery.isError ||
      !(messagesQuery.error instanceof ApiError) ||
      (!messagesQuery.error.isForbidden && !messagesQuery.error.isNotFound)
    ) {
      return;
    }

    if (deletingDialogIdsRef.current.has(activeDialogId)) {
      notifiedUnauthorizedDialogIdRef.current = activeDialogId;
    } else if (notifiedUnauthorizedDialogIdRef.current !== activeDialogId) {
      notifiedUnauthorizedDialogIdRef.current = activeDialogId;
      toast.error(t('chat.toasts.dialogAccessDenied'));
    }

    void queryClient.invalidateQueries({ queryKey: queryKeys.dialogs.list() });
    setSelectedDialogId(null);
    navigateToDialog(null, { replace: true });
  }, [
    activeDialogId,
    messagesQuery.isError,
    messagesQuery.error,
    queryClient,
    navigateToDialog,
    t,
  ]);

  useEffect(() => {
    if (
      !hasRouter ||
      !router ||
      routeDialogId ||
      isNewChatPending ||
      !dialogsQuery.isSuccess ||
      !activeDialogId
    ) {
      return;
    }

    const currentPath = router.state.location.pathname;
    if (currentPath === `/${lang}` || currentPath === `/${lang}/`) {
      navigateToDialog(activeDialogId, { replace: true });
    }
  }, [
    hasRouter,
    router,
    routeDialogId,
    isNewChatPending,
    dialogsQuery.isSuccess,
    activeDialogId,
    lang,
    navigateToDialog,
  ]);

  useEffect(() => {
    if (activeDialogId && activeGraphNodes.length > 0) {
      const last = activeGraphNodes[activeGraphNodes.length - 1].message;
      setLastMessagesByDialog((prev) =>
        prev[activeDialogId] === last.content ? prev : { ...prev, [activeDialogId]: last.content },
      );
    }
  }, [activeDialogId, activeGraphNodes]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeGraphNodes.length, lastMessageContent, isStreaming]);

  const handleSelectDialog = (dialogId: string) => {
    setIsNewChatPending(false);
    setSelectedDialogId(dialogId);
    navigateToDialog(dialogId);
  };

  const handleNewConversation = () =>
    runWithErrorToast(async () => {
      const created = await createDialogMutation.mutateAsync({});
      setIsNewChatPending(false);
      setSelectedDialogId(created.id);
      navigateToDialog(created.id);
    }, t('chat.toasts.newConversationError'));

  const handleRenameDialog = (dialogId: string, title: string) =>
    runWithErrorToast(async () => {
      await updateDialogMutation.mutateAsync({ dialogId, dto: { title } });
      toast.success(t('chat.toasts.renamedSuccess'));
    }, t('chat.toasts.renameError'));

  const handleDeleteDialog = (dialogId: string) =>
    runWithErrorToast(async () => {
      deletingDialogIdsRef.current.add(dialogId);
      try {
        await deleteDialogMutation.mutateAsync(dialogId);
      } catch (error) {
        deletingDialogIdsRef.current.delete(dialogId);
        throw error;
      }

      const nextDialogId = dialogs.find((dialog) => dialog.id !== dialogId)?.id ?? null;
      if (selectedDialogId === dialogId || activeDialogId === dialogId || routeDialogId === dialogId) {
        setSelectedDialogId(nextDialogId);
        navigateToDialog(nextDialogId, { replace: true });
      }
      removeDialogBranchSelections(setSelectedBranchesByDialog, dialogId);
      toast.success(t('chat.toasts.deletedSuccess'));
    }, t('chat.toasts.deleteError'));

  const handleDeleteAllDialogs = () =>
    runWithErrorToast(async () => {
      const deletedIds = dialogs.map((dialog) => dialog.id);
      for (const id of deletedIds) {
        deletingDialogIdsRef.current.add(id);
      }
      if (routeDialogId) {
        deletingDialogIdsRef.current.add(routeDialogId);
      }
      try {
        await deleteAllDialogsMutation.mutateAsync();
      } catch (error) {
        for (const id of deletedIds) {
          deletingDialogIdsRef.current.delete(id);
        }
        if (routeDialogId) {
          deletingDialogIdsRef.current.delete(routeDialogId);
        }
        throw error;
      }

      setIsNewChatPending(false);
      setSelectedDialogId(null);
      setSelectedBranchesByDialog({});
      setLastMessagesByDialog({});
      navigateToDialog(null, { replace: true });
      toast.success(t('chat.toasts.deletedAllSuccess'));
    }, t('chat.toasts.deleteAllError'));

  const handleSelectBranch = (node: ActiveGraphNode, direction: 'prev' | 'next') =>
    applyAdjacentBranchSelection(setSelectedBranchesByDialog, activeDialogId, node, direction);

  const handleEditMessage = async (messageId: string, newContent: string) => {
    const targetMessage =
      activeDialogId && !isSending ? activeMessages.find((msg) => msg.id === messageId) : undefined;
    if (!activeDialogId || !targetMessage) {
      return;
    }

    await runWithErrorToast(async () => {
      await streamEditMessageMutation.mutateAsync({
        dialogId: activeDialogId,
        messageId,
        parentMessageId: targetMessage.parentMessageId ?? null,
        dto: { content: newContent },
        onBranchCreated: (parentKey, createdMessageId) =>
          setBranchSelection(
            setSelectedBranchesByDialog,
            activeDialogId,
            parentKey,
            createdMessageId,
          ),
      });
    }, t('chat.toasts.editError'));
  };

  const submitMessage = async (rawContent: string) => {
    const content = rawContent.trim();
    if (!content || isSending) {
      return;
    }

    try {
      let targetDialogId = activeDialogId;
      let parentMessageId = activeLeafMessageId;
      if (!targetDialogId) {
        const created = await createDialogMutation.mutateAsync({});
        targetDialogId = created.id;
        parentMessageId = null;
        setIsNewChatPending(false);
        setSelectedDialogId(created.id);
        navigateToDialog(created.id, { replace: true });
      }

      setDraft('');
      await streamMessageMutation.mutateAsync({
        dialogId: targetDialogId,
        dto: { content, ...(parentMessageId ? { parentMessageId } : {}) },
      });
    } catch (error) {
      setDraft(content);
      toast.error(getAuthServerError(error as Error, t('chat.toasts.sendError')));
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutMutation.mutateAsync();
      navigateToDialog(null, { replace: true });
    } catch {
      toast.error(t('chat.toasts.signOutError'));
    }
  };

  return {
    draft,
    setDraft,
    isSidebarOpen,
    toggleSidebar: () => setIsSidebarOpen((prev) => !prev),
    mobileHistoryOpen,
    setMobileHistoryOpen,
    profileOpen,
    setProfileOpen,
    adminOpen,
    setAdminOpen,
    messagesEndRef,
    dialogsQuery,
    dialogs,
    activeDialogId,
    isVerifyingRouteDialog,
    messagesQuery,
    isStreaming,
    isSending,
    activeGraphNodes,
    hasStreamingAssistantContent,
    lastMessagesByDialog,
    isSigningOut: signOutMutation.isPending,
    showWelcomeState:
      !activeDialogId || (!messagesQuery.isPending && activeGraphNodes.length === 0),
    handleSelectDialog,
    handleNewConversation,
    handleRenameDialog,
    handleDeleteDialog,
    handleDeleteAllDialogs,
    handleSelectBranch,
    handleEditMessage,
    submitMessage,
    handleSignOut,
  };
}
