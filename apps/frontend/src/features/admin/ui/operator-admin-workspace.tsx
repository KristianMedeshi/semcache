import type { UserResponseDto } from '@semcache/shared-dtos';
import { useNavigate } from '@tanstack/react-router';
import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  useAdminDialogStatsQuery,
  useSemanticCacheSettingsQuery,
  useSemanticCacheStatsQuery,
} from '@/features/admin/model/use-admin';
import {
  type AdminSectionId,
  AdminSidebarContent,
  MobileAdminDrawer,
} from '@/features/admin/ui/admin-sidebar';
import { AdminUsersPanel } from '@/features/admin/ui/admin-users-panel';
import { AdminBenchmarksPanel } from '@/features/admin/ui/admin-benchmarks-panel';
import { DialogStatsPanel } from '@/features/admin/ui/dialog-stats-panel';
import { SemanticCacheSettingsPanel } from '@/features/admin/ui/semantic-cache-settings-panel';
import { SemanticCacheStatsPanel } from '@/features/admin/ui/semantic-cache-stats-panel';
import { useSignOutMutation } from '@/features/auth/model/use-auth';
import { ProfileSettingsDialog } from '@/features/auth/ui/profile-settings-dialog';
import {
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  useResizableSidebar,
} from '@/features/chat/model/use-resizable-sidebar';
import { SidebarAccountFooter } from '@/features/chat/ui/sidebar-account-footer';
import { useKnowledgeDocumentsQuery } from '@/features/knowledge-base/model/use-knowledge-base';
import { KnowledgeBaseWorkspace } from '@/features/knowledge-base/ui/knowledge-base-workspace';
import { LlmProvidersWorkspace } from '@/features/llm-providers/ui/llm-providers-workspace';
import { resolveLanguage } from '@/i18n';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { Button } from '@/shared/ui/button';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

function AdminOverviewSection() {
  const { t } = useTranslation();
  const dialogStatsQuery = useAdminDialogStatsQuery();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {t('admin.sections.overview.title')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('admin.sections.overview.description')}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void dialogStatsQuery.refetch()}
          disabled={dialogStatsQuery.isFetching}
        >
          <RefreshCw className={`size-4 ${dialogStatsQuery.isFetching ? 'animate-spin' : ''}`} />
          <span>{t('common.refresh')}</span>
        </Button>
      </div>

      <DialogStatsPanel
        stats={dialogStatsQuery.data}
        isPending={dialogStatsQuery.isPending}
        isError={dialogStatsQuery.isError}
      />
    </div>
  );
}

function AdminCacheSection() {
  const { t } = useTranslation();
  const cacheSettingsQuery = useSemanticCacheSettingsQuery();
  const cacheStatsQuery = useSemanticCacheStatsQuery();
  const documentsQuery = useKnowledgeDocumentsQuery();

  const isRefreshing =
    cacheSettingsQuery.isFetching || cacheStatsQuery.isFetching || documentsQuery.isFetching;

  const handleRefresh = () => {
    void cacheSettingsQuery.refetch();
    void cacheStatsQuery.refetch();
    void documentsQuery.refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {t('admin.sections.cache.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.sections.cache.description')}</p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
        >
          <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{t('common.refresh')}</span>
        </Button>
      </div>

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
    </div>
  );
}

export interface OperatorAdminWorkspaceProps {
  user: UserResponseDto;
  initialSection?: AdminSectionId;
  onSectionChange?: (section: AdminSectionId) => void;
}

export function OperatorAdminWorkspace({
  user,
  initialSection = 'overview',
  onSectionChange,
}: OperatorAdminWorkspaceProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const navigate = useNavigate();
  const signOutMutation = useSignOutMutation();

  const [activeSection, setActiveSection] = useState<AdminSectionId>(initialSection);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const { sidebarWidth, isResizing, handleResizeStart, handleResizeKeyDown } =
    useResizableSidebar();

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const handleSelectSection = (section: AdminSectionId) => {
    setActiveSection(section);
    onSectionChange?.(section);
  };

  const handleSignOut = async () => {
    try {
      await signOutMutation.mutateAsync();
      await navigate({ to: '/$lang/sign-in', params: { lang } });
    } catch {
      toast.error(t('chat.toasts.signOutError'));
    }
  };

  const sidebarFooter = (
    <SidebarAccountFooter
      user={user}
      onOpenProfileSettings={() => setProfileOpen(true)}
      onSignOut={() => void handleSignOut()}
      isSigningOut={signOutMutation.isPending}
      showAdminLink={false}
    />
  );

  const sidebarProps = {
    activeSection,
    onSelectSection: handleSelectSection,
    footer: sidebarFooter,
  };

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
      <AppHeader containerClassName="px-3 sm:px-5">
        <AppHeader.Left>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={t('admin.sidebar.openMenuAriaLabel')}
            className="md:hidden"
          >
            <Menu className="size-5" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            aria-label={
              isSidebarOpen
                ? t('admin.sidebar.collapseAriaLabel')
                : t('admin.sidebar.expandAriaLabel')
            }
            className="hidden md:inline-flex"
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="size-4.5" />
            ) : (
              <PanelLeftOpen className="size-4.5" />
            )}
          </Button>

          <AppHeader.Brand to="/">
            <BrandLogo compact className="sm:hidden" />
            <BrandLogo subtitle={t('common.operatorDashboard')} className="hidden sm:flex" />
          </AppHeader.Brand>

          <AppHeader.Divider />

          <AppHeader.Title
            title={t('admin.pageTitle')}
            badge={
              <Badge variant="teal" className="hidden sm:inline-flex">
                <SlidersHorizontal className="size-3" />
                {t('admin.adminBadge')}
              </Badge>
            }
            subtitle={t('common.signedInAs', { email: user.email })}
          />
        </AppHeader.Left>
      </AppHeader>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside
          aria-hidden={!isSidebarOpen}
          inert={!isSidebarOpen}
          style={{ width: isSidebarOpen ? `${sidebarWidth}px` : '0px' }}
          className={cn(
            'hidden shrink-0 overflow-hidden md:flex md:flex-col',
            isResizing ? 'transition-none' : 'transition-[width,opacity] duration-200 ease-in-out',
            isSidebarOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          <div style={{ width: `${sidebarWidth}px` }} className="flex h-full min-h-0 flex-col">
            <AdminSidebarContent {...sidebarProps} />
          </div>
        </aside>

        {isSidebarOpen ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t('admin.sidebar.resizeAriaLabel')}
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={MAX_SIDEBAR_WIDTH}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            onPointerDown={handleResizeStart}
            onKeyDown={handleResizeKeyDown}
            className={cn(
              "relative hidden w-px shrink-0 cursor-col-resize select-none bg-border transition-colors before:absolute before:inset-y-0 before:-right-1 before:-left-1 before:content-[''] hover:bg-primary/60 focus-visible:bg-primary focus-visible:outline-none md:block",
              isResizing ? 'bg-primary' : null,
            )}
          />
        ) : null}

        <main className="flex min-h-0 flex-1 flex-col bg-background">
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            <div className="mx-auto flex w-full max-w-5xl flex-col space-y-6">
              {activeSection === 'overview' ? <AdminOverviewSection /> : null}
              {activeSection === 'benchmarks' ? <AdminBenchmarksPanel /> : null}
              {activeSection === 'providers' ? <LlmProvidersWorkspace /> : null}
              {activeSection === 'cache' ? <AdminCacheSection /> : null}
              {activeSection === 'knowledge-base' ? <KnowledgeBaseWorkspace /> : null}
              {activeSection === 'users' ? <AdminUsersPanel /> : null}
            </div>
          </div>
        </main>
      </div>

      <MobileAdminDrawer
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
        {...sidebarProps}
      />

      <ProfileSettingsDialog user={user} open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
