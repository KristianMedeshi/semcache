import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BookOpen, Cpu, Loader2, ShieldAlert, SlidersHorizontal, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { listUsers, revokeUserSessions } from '@/features/auth/api/auth.client';
import { getBcp47Locale, resolveLanguage } from '@/i18n';
import { queryKeys } from '@/shared/api/query-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';

export interface AdminOperatorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AdminOperatorDialog({ open, onOpenChange }: AdminOperatorDialogProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const client = useQueryClient();

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(),
    queryFn: listUsers,
    enabled: open,
  });

  const revokeMutation = useMutation({
    mutationFn: revokeUserSessions,
    onSuccess: (result) => {
      toast.success(t('auth.operatorDirectory.revokedToast', { count: result.revokedCount }));
      void client.invalidateQueries({ queryKey: queryKeys.users.list() });
    },
    onError: () => {
      toast.error(t('auth.operatorDirectory.revokeErrorToast'));
    },
  });

  const users = usersQuery.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5 text-primary" />
            {t('auth.operatorDirectory.title')}
          </DialogTitle>
          <DialogDescription>{t('auth.operatorDirectory.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-accent/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {t('auth.operatorDirectory.manageBanner')}
          </span>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/admin" params={{ lang }}>
                <SlidersHorizontal className="size-3.5 text-primary" />
                {t('common.adminPanel')}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/admin/llm-providers" params={{ lang }}>
                <Cpu className="size-3.5 text-primary" />
                {t('common.llmProviders')}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/knowledge-base" params={{ lang }}>
                <BookOpen className="size-3.5 text-primary" />
                {t('common.knowledgeBase')}
              </Link>
            </Button>
          </div>
        </div>

        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {usersQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t('auth.operatorDirectory.loadingSubscribers')}
            </div>
          ) : users.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('auth.operatorDirectory.emptySubscribers')}
            </p>
          ) : (
            users.map((account) => (
              <div
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{account.email}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge variant={account.role === 'admin' ? 'teal' : 'secondary'}>
                      {account.role === 'admin' ? t('auth.roles.admin') : t('auth.roles.customer')}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {t('auth.operatorDirectory.joinedDate', {
                        date: new Date(account.createdAt).toLocaleDateString(locale),
                      })}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => revokeMutation.mutate(account.id)}
                  disabled={revokeMutation.isPending}
                >
                  <ShieldAlert className="size-3.5" />
                  {t('auth.operatorDirectory.revokeSessions')}
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
