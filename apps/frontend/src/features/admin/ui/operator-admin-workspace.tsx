import { Link } from '@tanstack/react-router';
import type { UserResponseDto } from '@semcache/shared-dtos';
import { ArrowLeft, BookOpen, Cpu, RefreshCw, SlidersHorizontal, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminDialogStatsQuery,
  useSemanticCacheSettingsQuery,
  useSemanticCacheStatsQuery,
} from '@/features/admin/model/use-admin';
import { DialogStatsPanel } from '@/features/admin/ui/dialog-stats-panel';
import { SemanticCacheSettingsPanel } from '@/features/admin/ui/semantic-cache-settings-panel';
import { SemanticCacheStatsPanel } from '@/features/admin/ui/semantic-cache-stats-panel';
import { AdminOperatorDialog } from '@/features/auth/ui/admin-operator-dialog';
import { useKnowledgeDocumentsQuery } from '@/features/knowledge-base/model/use-knowledge-base';
import { resolveLanguage } from '@/i18n';
import { Button } from '@/shared/ui/button';
import { OperatorWorkspaceShell } from '@/widgets/operator-workspace-shell/ui/operator-workspace-shell';

export interface OperatorAdminWorkspaceProps {
  user: UserResponseDto;
}

export function OperatorAdminWorkspace({ user }: OperatorAdminWorkspaceProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [subscribersOpen, setSubscribersOpen] = useState(false);

  const dialogStatsQuery = useAdminDialogStatsQuery();
  const cacheSettingsQuery = useSemanticCacheSettingsQuery();
  const cacheStatsQuery = useSemanticCacheStatsQuery();
  const documentsQuery = useKnowledgeDocumentsQuery();

  const isRefreshing =
    dialogStatsQuery.isFetching ||
    cacheSettingsQuery.isFetching ||
    cacheStatsQuery.isFetching ||
    documentsQuery.isFetching;

  const handleRefreshAll = () => {
    void dialogStatsQuery.refetch();
    void cacheSettingsQuery.refetch();
    void cacheStatsQuery.refetch();
    void documentsQuery.refetch();
  };

  return (
    <>
      <OperatorWorkspaceShell
        title={t('admin.pageTitle')}
        badgeIcon={<SlidersHorizontal className="size-3" />}
        badgeLabel={t('admin.adminBadge')}
        userEmail={user.email}
        toolbarLeft={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang" params={{ lang }}>
                <ArrowLeft className="size-4" />
                <span>{t('common.supportChat')}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/knowledge-base" params={{ lang }}>
                <BookOpen className="size-4 text-primary" />
                <span>{t('common.knowledgeBase')}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/admin/llm-providers" params={{ lang }}>
                <Cpu className="size-4 text-primary" />
                <span>{t('common.llmProviders')}</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSubscribersOpen(true)}
            >
              <Users className="size-4 text-primary" />
              <span>{t('admin.subscribers')}</span>
            </Button>
          </>
        }
        toolbarRight={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isRefreshing}
          >
            <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{t('common.refresh')}</span>
          </Button>
        }
      >
        <DialogStatsPanel
          stats={dialogStatsQuery.data}
          isPending={dialogStatsQuery.isPending}
          isError={dialogStatsQuery.isError}
        />

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <SemanticCacheSettingsPanel
              settings={cacheSettingsQuery.data}
              isPending={cacheSettingsQuery.isPending}
            />
          </div>
          <div className="lg:col-span-5">
            <SemanticCacheStatsPanel
              stats={cacheStatsQuery.data}
              documents={documentsQuery.data ?? []}
              isPending={cacheStatsQuery.isPending}
            />
          </div>
        </div>
      </OperatorWorkspaceShell>

      <AdminOperatorDialog open={subscribersOpen} onOpenChange={setSubscribersOpen} />
    </>
  );
}
