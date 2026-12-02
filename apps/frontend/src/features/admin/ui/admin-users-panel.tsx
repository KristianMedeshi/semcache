import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { listUsers, revokeUserSessions } from '@/features/auth/api/auth.client';
import { getBcp47Locale } from '@/i18n';
import { queryKeys } from '@/shared/api/query-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';

export function AdminUsersPanel() {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const client = useQueryClient();

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(),
    queryFn: listUsers,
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {t('admin.sections.users.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.sections.users.description')}</p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void usersQuery.refetch()}
          disabled={usersQuery.isFetching}
        >
          <RefreshCw className={`size-4 ${usersQuery.isFetching ? 'animate-spin' : ''}`} />
          <span>{t('common.refresh')}</span>
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            {t('auth.operatorDirectory.title')}
          </CardTitle>
          <CardDescription>{t('auth.operatorDirectory.description')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {usersQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t('auth.operatorDirectory.loadingSubscribers')}
            </div>
          ) : usersQuery.isError ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <p className="text-sm text-destructive">{t('admin.sections.users.loadError')}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void usersQuery.refetch()}
              >
                {t('common.retry')}
              </Button>
            </div>
          ) : users.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('auth.operatorDirectory.emptySubscribers')}
            </p>
          ) : (
            users.map((account) => (
              <div
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3.5"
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
        </CardContent>
      </Card>
    </div>
  );
}
