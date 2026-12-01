import type { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { DialogMessageResponseDto, DialogResponseDto } from '@semcache/shared-dtos';
import { useSignOutMutation } from '@/features/auth/model/use-auth';
import {
  type BranchSelectionsByDialog,
  removeDialogBranchSelections,
  runWithErrorToast,
  setBranchSelection,
} from '@/features/chat/model/chat-workspace.helpers';
import {
  useCreateDialogMutation,
  useDeleteAllDialogsMutation,
  useDeleteDialogMutation,
  useStreamEditMessageMutation,
  useStreamMessageMutation,
  useUpdateDialogMutation,
} from '@/features/chat/model/use-chat';
import { getAuthServerError } from '@/shared/api/api-client';

export function useChatActions({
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
}: {
  dialogs: DialogResponseDto[];
  routeDialogId?: string;
  selectedDialogId: string | null;
  setSelectedDialogId: (id: string | null) => void;
  activeDialogId: string | null;
  activeMessages: DialogMessageResponseDto[];
  activeLeafMessageId: string | null;
  navigateToDialog: (dialogId: string | null, options?: { replace?: boolean }) => void;
  withDeletingGuard: (ids: string[], action: () => Promise<void>) => Promise<void>;
  setSelectedBranchesByDialog: Dispatch<SetStateAction<BranchSelectionsByDialog>>;
  setLastMessagesByDialog: Dispatch<SetStateAction<Record<string, string>>>;
  setDraft: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useTranslation();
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

  const handleRenameDialog = (dialogId: string, title: string) =>
    runWithErrorToast(async () => {
      await updateDialogMutation.mutateAsync({ dialogId, dto: { title } });
      toast.success(t('chat.toasts.renamedSuccess'));
    }, t('chat.toasts.renameError'));

  const handleDeleteDialog = (dialogId: string) =>
    runWithErrorToast(async () => {
      await withDeletingGuard([dialogId], async () => {
        await deleteDialogMutation.mutateAsync(dialogId);
      });
      const nextDialogId = dialogs.find((dialog) => dialog.id !== dialogId)?.id ?? null;
      if (
        selectedDialogId === dialogId ||
        activeDialogId === dialogId ||
        routeDialogId === dialogId
      ) {
        setSelectedDialogId(nextDialogId);
        navigateToDialog(nextDialogId, { replace: true });
      }
      removeDialogBranchSelections(setSelectedBranchesByDialog, dialogId);
      toast.success(t('chat.toasts.deletedSuccess'));
    }, t('chat.toasts.deleteError'));

  const handleDeleteAllDialogs = () =>
    runWithErrorToast(async () => {
      const ids = dialogs.map((dialog) => dialog.id);
      if (routeDialogId) {
        ids.push(routeDialogId);
      }
      await withDeletingGuard(ids, async () => {
        await deleteAllDialogsMutation.mutateAsync();
      });

      setSelectedDialogId(null);
      setSelectedBranchesByDialog({});
      setLastMessagesByDialog({});
      navigateToDialog(null, { replace: true });
      toast.success(t('chat.toasts.deletedAllSuccess'));
    }, t('chat.toasts.deleteAllError'));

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
        setSelectedDialogId(created.id);
        navigateToDialog(created.id);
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
    isStreaming,
    isSending,
    isSigningOut: signOutMutation.isPending,
    handleRenameDialog,
    handleDeleteDialog,
    handleDeleteAllDialogs,
    handleEditMessage,
    submitMessage,
    handleSignOut,
  };
}
