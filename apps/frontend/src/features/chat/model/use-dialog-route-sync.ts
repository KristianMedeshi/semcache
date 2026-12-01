import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { SupportedLanguage } from '@/i18n';
import { ApiError } from '@/shared/api/api-client';
import { queryKeys } from '@/shared/api/query-client';

interface DialogLike {
  id: string;
}

export function useDialogRouteSync({
  routeDialogId,
  lang,
  dialogs,
  dialogsIsPending,
  dialogsIsSuccess,
}: {
  routeDialogId?: string;
  lang: SupportedLanguage;
  dialogs: DialogLike[];
  dialogsIsPending: boolean;
  dialogsIsSuccess: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const router = useRouter({ warn: false });
  const hasRouter = Boolean(router && typeof router.navigate === 'function');
  const [selectedDialogId, setSelectedDialogId] = useState<string | null>(null);
  const deletingDialogIdsRef = useRef<Set<string>>(new Set());
  const notifiedUnauthorizedDialogIdRef = useRef<string | null>(null);

  const isVerifyingRouteDialog = Boolean(routeDialogId) && dialogsIsPending;
  const hasMatchingDialog =
    Boolean(routeDialogId) && dialogs.some((dialog) => dialog.id === routeDialogId);
  const isRouteDialogOwned = dialogsIsSuccess && hasMatchingDialog;
  const isRouteDialogUnauthorized =
    Boolean(routeDialogId) && dialogsIsSuccess && !hasMatchingDialog;

  const activeDialogId = routeDialogId
    ? isRouteDialogOwned
      ? routeDialogId
      : null
    : selectedDialogId;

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

  const handleUnauthorizedDialog = useCallback(
    (dialogId: string, invalidateList = false) => {
      if (deletingDialogIdsRef.current.has(dialogId)) {
        notifiedUnauthorizedDialogIdRef.current = dialogId;
        return;
      }
      if (notifiedUnauthorizedDialogIdRef.current !== dialogId) {
        notifiedUnauthorizedDialogIdRef.current = dialogId;
        toast.error(t('chat.toasts.dialogAccessDenied'));
      }
      if (invalidateList) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.dialogs.list() });
      }
      setSelectedDialogId(null);
      navigateToDialog(null, { replace: true });
    },
    [navigateToDialog, queryClient, t],
  );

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
    if (isRouteDialogUnauthorized && routeDialogId) {
      handleUnauthorizedDialog(routeDialogId);
    }
  }, [isRouteDialogUnauthorized, routeDialogId, handleUnauthorizedDialog]);

  useEffect(() => {
    if (hasRouter) {
      setSelectedDialogId(routeDialogId ?? null);
    }
  }, [hasRouter, routeDialogId]);

  const checkMessagesQueryError = useCallback(
    (isError: boolean, error: unknown) => {
      if (
        !activeDialogId ||
        !isError ||
        !(error instanceof ApiError) ||
        (!error.isForbidden && !error.isNotFound)
      ) {
        return;
      }
      handleUnauthorizedDialog(activeDialogId, true);
    },
    [activeDialogId, handleUnauthorizedDialog],
  );

  const withDeletingGuard = useCallback(async (ids: string[], action: () => Promise<void>) => {
    for (const id of ids) {
      deletingDialogIdsRef.current.add(id);
    }
    try {
      await action();
    } catch (error) {
      for (const id of ids) {
        deletingDialogIdsRef.current.delete(id);
      }
      throw error;
    }
  }, []);

  return {
    selectedDialogId,
    setSelectedDialogId,
    activeDialogId,
    isVerifyingRouteDialog,
    navigateToDialog,
    checkMessagesQueryError,
    withDeletingGuard,
  };
}
