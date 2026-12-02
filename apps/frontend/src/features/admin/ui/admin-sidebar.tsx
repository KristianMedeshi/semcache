import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Cpu,
  Database,
  Gauge,
  type LucideIcon,
  Users,
} from 'lucide-react';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveLanguage } from '@/i18n';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/shared/ui/dialog';

export type AdminSectionId =
  | 'overview'
  | 'benchmarks'
  | 'providers'
  | 'cache'
  | 'knowledge-base'
  | 'users';

export const ADMIN_SECTION_IDS: readonly AdminSectionId[] = [
  'overview',
  'benchmarks',
  'providers',
  'cache',
  'knowledge-base',
  'users',
];

export function parseAdminSection(value: unknown): AdminSectionId {
  if (typeof value === 'string' && (ADMIN_SECTION_IDS as readonly string[]).includes(value)) {
    return value as AdminSectionId;
  }
  return 'overview';
}

interface AdminNavItem {
  id: AdminSectionId;
  label: string;
  icon: LucideIcon;
}

interface AdminNavGroup {
  id: string;
  label: string;
  items: readonly AdminNavItem[];
}

function getAdminNavGroups(t: TFunction): readonly AdminNavGroup[] {
  return [
    {
      id: 'monitoring',
      label: t('admin.sidebar.groups.monitoring'),
      items: [
        { id: 'overview', label: t('admin.sections.overview.navLabel'), icon: BarChart3 },
        { id: 'benchmarks', label: t('admin.sections.benchmarks.navLabel'), icon: Gauge },
      ],
    },
    {
      id: 'configuration',
      label: t('admin.sidebar.groups.configuration'),
      items: [
        { id: 'providers', label: t('admin.sections.providers.navLabel'), icon: Cpu },
        { id: 'cache', label: t('admin.sections.cache.navLabel'), icon: Database },
        { id: 'knowledge-base', label: t('admin.sections.knowledgeBase.navLabel'), icon: BookOpen },
      ],
    },
    {
      id: 'access',
      label: t('admin.sidebar.groups.access'),
      items: [{ id: 'users', label: t('admin.sections.users.navLabel'), icon: Users }],
    },
  ];
}

export interface AdminSidebarProps {
  activeSection: AdminSectionId;
  onSelectSection: (section: AdminSectionId) => void;
  footer?: ReactNode;
}

export function AdminSidebarContent({ activeSection, onSelectSection, footer }: AdminSidebarProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-secondary/35">
      <div className="shrink-0 border-b p-3.5">
        <Button
          asChild
          variant="outline"
          className="w-full justify-start rounded-xl bg-background shadow-xs"
        >
          <Link to="/$lang" params={{ lang }}>
            <ArrowLeft className="size-4" />
            <span>{t('common.supportChat')}</span>
          </Link>
        </Button>
      </div>

      <nav
        aria-label={t('admin.sidebar.navAriaLabel')}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto p-2.5"
      >
        {getAdminNavGroups(t).map((group) => (
          <div key={group.id} className="space-y-1">
            <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.label}
            </p>
            {group.items.map(({ id, label, icon: Icon }) => {
              const isSelected = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectSection(id)}
                  aria-current={isSelected ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      isSelected ? 'text-primary' : 'text-muted-foreground',
                    )}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {footer}
    </div>
  );
}

export interface MobileAdminDrawerProps extends AdminSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MobileAdminDrawer({
  open,
  onOpenChange,
  onSelectSection,
  ...rest
}: MobileAdminDrawerProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent className="p-0">
        <div className="border-b px-4 py-3.5">
          <DialogTitle className="text-sm font-semibold">
            {t('admin.sidebar.mobileTitle')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t('admin.sidebar.mobileDescription')}
          </DialogDescription>
        </div>
        <AdminSidebarContent
          {...rest}
          onSelectSection={(section) => {
            onSelectSection(section);
            onOpenChange(false);
          }}
        />
      </SheetContent>
    </Dialog>
  );
}
