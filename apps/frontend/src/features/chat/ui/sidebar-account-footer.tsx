import { Link, useRouter } from '@tanstack/react-router';
import type { UserResponseDto } from '@semcache/shared-dtos';
import {
  BookOpen,
  Check,
  ChevronsUpDown,
  Cpu,
  Languages,
  LogOut,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isAdmin } from '@/features/auth/api/auth.client';
import { type ThemeMode, useTheme } from '@/features/theme/model/ui.store';
import { type SupportedLanguage, replacePathLanguage, resolveLanguage } from '@/i18n';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

export interface SidebarAccountFooterProps {
  user: UserResponseDto;
  onOpenProfileSettings: () => void;
  onOpenAdminDirectory: () => void;
  onSignOut: () => void;
  isSigningOut?: boolean;
  onDeleteAllActivity?: () => Promise<void> | void;
  hasDialogs?: boolean;
  isDeletingAllActivity?: boolean;
}

function getUserInitials(email: string): string {
  const local = email.split('@')[0] ?? 'SC';
  return local.slice(0, 2).toUpperCase();
}

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode;
  label: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SidebarAccountFooter({
  user,
  onOpenProfileSettings,
  onOpenAdminDirectory,
  onSignOut,
  isSigningOut,
  onDeleteAllActivity,
  hasDialogs = false,
  isDeletingAllActivity = false,
}: SidebarAccountFooterProps) {
  const adminUser = isAdmin(user);
  const { theme, setTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter({ warn: false });
  const activeLanguage = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);

  const handleSelectLanguage = async (nextLang: SupportedLanguage) => {
    await i18n.changeLanguage(nextLang);
    if (router && typeof router.navigate === 'function') {
      const { pathname, searchStr, hash } = router.state.location;
      const nextPath = replacePathLanguage(pathname, nextLang);
      if (nextPath !== pathname) {
        await router.navigate({ href: `${nextPath}${searchStr}${hash}`, replace: true });
      }
    }
  };

  const themeLabels: Record<ThemeMode, string> = {
    light: t('theme.light'),
    dark: t('theme.dark'),
    system: t('theme.system'),
  };

  const languageOptions: ReadonlyArray<{ value: SupportedLanguage; label: string }> = [
    { value: 'en', label: t('common.languages.en') },
    { value: 'uk', label: t('common.languages.uk') },
  ];

  const handleConfirmDeleteAll = async () => {
    if (!onDeleteAllActivity) {
      return;
    }
    setConfirmDeleteAllOpen(false);
    await onDeleteAllActivity();
  };

  const roleLabel = adminUser ? t('common.operator') : t('common.subscriber');

  return (
    <div className="shrink-0 border-t bg-card/70 px-3 py-2.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('chat.accountFooter.menuAriaLabel')}
            className="h-auto w-full justify-between gap-2 rounded-xl px-2 py-1.5"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Avatar className="size-8 shrink-0 border border-border">
                <AvatarFallback className="bg-primary/10 text-xs text-primary">
                  {getUserInitials(user.email)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 text-left">
                <span className="block truncate text-xs font-medium text-foreground">
                  {user.email}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {roleLabel}
                </span>
              </span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          className="w-(--radix-dropdown-menu-trigger-width)"
        >
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col gap-1">
              <p className="truncate text-sm font-medium text-foreground">{user.email}</p>
              <div className="flex items-center gap-1.5">
                <Badge variant="teal" className="text-[10px] uppercase">
                  {roleLabel}
                </Badge>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3 text-emerald-600" />
                  {t('common.verified')}
                </span>
              </div>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onOpenProfileSettings}>
            <Settings className="size-4 text-muted-foreground" />
            {t('chat.accountFooter.accountSettings')}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {(() => {
                const ActiveThemeIcon =
                  THEME_OPTIONS.find((option) => option.value === theme)?.icon ?? Monitor;
                return <ActiveThemeIcon className="size-4 text-muted-foreground" />;
              })()}
              <span>{t('theme.title')}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {THEME_OPTIONS.map(({ value, icon: Icon }) => (
                <DropdownMenuItem key={value} onSelect={() => setTheme(value)}>
                  <Icon className="size-4 text-muted-foreground" />
                  <span className="flex-1">{themeLabels[value]}</span>
                  {theme === value ? <Check className="size-4 text-primary" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Languages className="size-4 text-muted-foreground" />
              <span>{t('common.language')}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {languageOptions.map(({ value, label }) => (
                <DropdownMenuItem key={value} onSelect={() => void handleSelectLanguage(value)}>
                  <span className="flex-1">{label}</span>
                  {activeLanguage === value ? <Check className="size-4 text-primary" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {onDeleteAllActivity ? (
            <DropdownMenuItem
              onSelect={() => setConfirmDeleteAllOpen(true)}
              disabled={!hasDialogs || isDeletingAllActivity}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="size-4" />
              {t('chat.accountFooter.deleteAllActivity')}
            </DropdownMenuItem>
          ) : null}
          {adminUser ? (
            <>
              <DropdownMenuItem onSelect={onOpenAdminDirectory}>
                <Users className="size-4 text-muted-foreground" />
                {t('chat.accountFooter.operatorDirectory')}
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/$lang/admin" params={{ lang: activeLanguage }}>
                  <SlidersHorizontal className="size-4 text-muted-foreground" />
                  {t('common.adminPanel')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/$lang/admin/llm-providers" params={{ lang: activeLanguage }}>
                  <Cpu className="size-4 text-muted-foreground" />
                  {t('common.llmProviders')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/$lang/knowledge-base" params={{ lang: activeLanguage }}>
                  <BookOpen className="size-4 text-muted-foreground" />
                  {t('common.knowledgeBase')}
                </Link>
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={onSignOut}
            disabled={isSigningOut}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="size-4" />
            {t('common.signOut')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirmDeleteAllOpen} onOpenChange={setConfirmDeleteAllOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('chat.accountFooter.deleteAllTitle')}</DialogTitle>
            <DialogDescription>{t('chat.accountFooter.deleteAllDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDeleteAllOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeletingAllActivity}
              onClick={() => void handleConfirmDeleteAll()}
            >
              {t('chat.accountFooter.deleteAllConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
