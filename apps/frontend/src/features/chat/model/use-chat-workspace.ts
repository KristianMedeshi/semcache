import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type BranchSelectionsByDialog,
  applyAdjacentBranchSelection,
} from '@/features/chat/model/chat-workspace.helpers';
import {
  type ActiveGraphNode,
  resolveActiveMessagePath,
} from '@/features/chat/model/message-graph';
import {
  STREAMING_ASSISTANT_MESSAGE_ID,
  useDialogMessagesQuery,
  useDialogsQuery,
} from '@/features/chat/model/use-chat';
import { useChatActions } from '@/features/chat/model/use-chat-actions';
import { useDialogRouteSync } from '@/features/chat/model/use-dialog-route-sync';
import { resolveLanguage } from '@/i18n';

export function useChatWorkspace(routeDialogId?: string) {
  const { i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [draft, setDraft] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [lastMessagesByDialog, setLastMessagesByDialog] = useState<Record<string, string>>({});
  const [selectedBranchesByDialog, setSelectedBranchesByDialog] =
    useState<BranchSelectionsByDialog>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const dialogsQuery = useDialogsQuery();
  const dialogs = dialogsQuery.data ?? [];

  const {
    selectedDialogId,
    setSelectedDialogId,
    activeDialogId,
    isVerifyingRouteDialog,
    navigateToDialog,
    checkMessagesQueryError,
    withDeletingGuard,
  } = useDialogRouteSync({
    routeDialogId,
    lang,
    dialogs,
    dialogsIsPending: dialogsQuery.isPending,
    dialogsIsSuccess: dialogsQuery.isSuccess,
  });

  const messagesQuery = useDialogMessagesQuery(activeDialogId);
  const activeMessages = messagesQuery.data ?? [];
  const activeBranchSelections = useMemo(
    () => (activeDialogId ? (selectedBranchesByDialog[activeDialogId] ?? {}) : {}),
    [activeDialogId, selectedBranchesByDialog],
  );

  const { nodes: activeGraphNodes, activeLeafMessageId } = useMemo(
    () => resolveActiveMessagePath(activeMessages, activeBranchSelections),
    [activeMessages, activeBranchSelections],
  );

  const actions = useChatActions({
    dialogs,
    routeDialogId,
    selectedDialogId,
    setSelectedDialogId,
    activeDialogId,
    activeMessages,
    activeLeafMessageId,
    navigateToDialog,
    withDeletingGuard,
    setSelectedBranchesByDialog,
    setLastMessagesByDialog,
    setDraft,
  });

  const hasStreamingAssistantContent = activeGraphNodes.some(
    (node) => node.message.id === STREAMING_ASSISTANT_MESSAGE_ID && node.message.content.length > 0,
  );
  const lastMessageContent = activeGraphNodes[activeGraphNodes.length - 1]?.message.content ?? '';

  useEffect(() => {
    checkMessagesQueryError(messagesQuery.isError, messagesQuery.error);
  }, [checkMessagesQueryError, messagesQuery.isError, messagesQuery.error]);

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
  }, [activeGraphNodes.length, lastMessageContent, actions.isStreaming]);

  const handleSelectDialog = (dialogId: string) => {
    setSelectedDialogId(dialogId);
    navigateToDialog(dialogId);
  };

  const handleNewConversation = () => {
    setSelectedDialogId(null);
    navigateToDialog(null);
  };

  const handleSelectBranch = (node: ActiveGraphNode, direction: 'prev' | 'next') =>
    applyAdjacentBranchSelection(setSelectedBranchesByDialog, activeDialogId, node, direction);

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
    activeGraphNodes,
    hasStreamingAssistantContent,
    lastMessagesByDialog,
    showWelcomeState:
      !activeDialogId || (!messagesQuery.isPending && activeGraphNodes.length === 0),
    handleSelectDialog,
    handleNewConversation,
    handleSelectBranch,
    ...actions,
  };
}
