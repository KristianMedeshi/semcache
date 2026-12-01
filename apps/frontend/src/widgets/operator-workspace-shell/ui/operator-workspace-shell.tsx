import { Link } from '@tanstack/react-router';
import { ArrowLeft, BookOpen, Cpu, SlidersHorizontal } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveLanguage } from '@/i18n';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { Button } from '@/shared/ui/button';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

export type OperatorWorkspaceSection = 'admin' | 'knowledge-base' | 'llm-providers';

export interface OperatorWorkspaceShellProps {
  currentSection: OperatorWorkspaceSection;
  title: string;
  badgeIcon: ReactNode;
  badgeLabel: string;
  userEmail: string;
  toolbarLeftExtra?: ReactNode;
  toolbarRight?: ReactNode;
  overlay?: ReactNode;
  containerProps?: HTMLAttributes<HTMLDivElement>;
  containerClassName?: string;
  children: ReactNode;
}

export function OperatorWorkspaceShell({
  currentSection,
  title,
  badgeIcon,
  badgeLabel,
  userEmail,
  toolbarLeftExtra,
  toolbarRight,
  overlay,
  containerProps,
  containerClassName,
  children,
}: OperatorWorkspaceShellProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);

  return (
    <div
      {...containerProps}
      className={cn(
        'min-h-screen bg-background text-foreground',
        containerClassName,
        containerProps?.className,
      )}
    >
      {overlay}

      <AppHeader containerClassName="mx-auto max-w-7xl px-4 sm:px-6">
        <AppHeader.Left>
          <AppHeader.Brand to="/">
            <BrandLogo compact className="sm:hidden" />
            <BrandLogo subtitle={t('common.operatorDashboard')} className="hidden sm:flex" />
          </AppHeader.Brand>
          <AppHeader.Divider />
          <AppHeader.Title
            title={title}
            badge={
              <Badge variant="teal" className="hidden sm:inline-flex">
                {badgeIcon}
                {badgeLabel}
              </Badge>
            }
            subtitle={t('common.signedInAs', { email: userEmail })}
          />
        </AppHeader.Left>
      </AppHeader>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang" params={{ lang }}>
                <ArrowLeft className="size-4" />
                <span>{t('common.supportChat')}</span>
              </Link>
            </Button>
            {currentSection !== 'admin' ? (
              <Button asChild variant="outline" size="sm">
                <Link to="/$lang/admin" params={{ lang }}>
                  <SlidersHorizontal className="size-4 text-primary" />
                  <span>{t('common.adminPanel')}</span>
                </Link>
              </Button>
            ) : null}
            {currentSection !== 'knowledge-base' ? (
              <Button asChild variant="outline" size="sm">
                <Link to="/$lang/knowledge-base" params={{ lang }}>
                  <BookOpen className="size-4 text-primary" />
                  <span>{t('common.knowledgeBase')}</span>
                </Link>
              </Button>
            ) : null}
            {currentSection === 'admin' ? (
              <Button asChild variant="outline" size="sm">
                <Link to="/$lang/admin/llm-providers" params={{ lang }}>
                  <Cpu className="size-4 text-primary" />
                  <span>{t('common.llmProviders')}</span>
                </Link>
              </Button>
            ) : null}
            {toolbarLeftExtra}
          </div>
          {toolbarRight ? (
            <div className="flex flex-wrap items-center gap-2">{toolbarRight}</div>
          ) : null}
        </div>
        {children}
      </main>
    </div>
  );
}
