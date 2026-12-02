import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { Button } from '@/shared/ui/button';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

export interface ChatHeaderProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOpenMobileHistory: () => void;
}

export function ChatHeader({
  isSidebarOpen,
  onToggleSidebar,
  onOpenMobileHistory,
}: ChatHeaderProps) {
  const { t } = useTranslation();

  return (
    <AppHeader containerClassName="px-3 sm:px-5">
      <AppHeader.Left>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMobileHistory}
          aria-label={t('chat.header.openHistoryAriaLabel')}
          className="md:hidden"
        >
          <Menu className="size-5" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          aria-label={
            isSidebarOpen
              ? t('chat.header.collapseSidebarAriaLabel')
              : t('chat.header.expandSidebarAriaLabel')
          }
          className="hidden md:inline-flex"
        >
          {isSidebarOpen ? (
            <PanelLeftClose className="size-4.5" />
          ) : (
            <PanelLeftOpen className="size-4.5" />
          )}
        </Button>

        <AppHeader.Brand>
          <BrandLogo compact className="sm:hidden" />
          <BrandLogo subtitle={t('common.customerSupport')} className="hidden sm:flex" />
        </AppHeader.Brand>

        <AppHeader.Divider />

        <AppHeader.Title
          title={t('chat.header.title')}
          badge={
            <Badge variant="success" className="hidden px-2 py-0.5 text-[11px] sm:inline-flex">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              {t('chat.header.online')}
            </Badge>
          }
          subtitle={t('chat.header.subtitle')}
        />
      </AppHeader.Left>
    </AppHeader>
  );
}
