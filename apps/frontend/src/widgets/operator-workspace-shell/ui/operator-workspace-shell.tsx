import type { HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

export interface OperatorWorkspaceShellProps {
  title: string;
  badgeIcon: ReactNode;
  badgeLabel: string;
  userEmail: string;
  toolbarLeft: ReactNode;
  toolbarRight?: ReactNode;
  overlay?: ReactNode;
  containerProps?: HTMLAttributes<HTMLDivElement>;
  containerClassName?: string;
  children: ReactNode;
}

export function OperatorWorkspaceShell({
  title,
  badgeIcon,
  badgeLabel,
  userEmail,
  toolbarLeft,
  toolbarRight,
  overlay,
  containerProps,
  containerClassName,
  children,
}: OperatorWorkspaceShellProps) {
  const { t } = useTranslation();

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
          <div className="flex flex-wrap items-center gap-2">{toolbarLeft}</div>
          {toolbarRight ? <div className="flex flex-wrap items-center gap-2">{toolbarRight}</div> : null}
        </div>
        {children}
      </main>
    </div>
  );
}
