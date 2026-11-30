import { Link } from '@tanstack/react-router';
import type { UserResponseDto } from '@semcache/shared-dtos';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isAdmin } from '@/features/auth/api/auth.client';
import { useCurrentUserQuery } from '@/features/auth/model/use-auth';
import { resolveLanguage } from '@/i18n';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { CardDescription } from '@/shared/ui/card-description';
import { CardHeader } from '@/shared/ui/card-header';
import { CardTitle } from '@/shared/ui/card-title';
import { SessionLoadingScreen } from '@/shared/ui/session-loading-screen';

export interface AdminAccessGuardProps {
  title: string;
  forbiddenDescription: string;
  redirectTo: string;
  children: (user: UserResponseDto) => ReactNode;
}

export function AdminAccessGuard({
  title,
  forbiddenDescription,
  redirectTo,
  children,
}: AdminAccessGuardProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const { data: user, isPending } = useCurrentUserQuery();

  if (isPending) {
    return (
      <SessionLoadingScreen
        subtitle={t('common.operatorDashboard')}
        title={title}
        description={t('auth.adminGuard.verifyingPermissions')}
      />
    );
  }

  if (!user || !isAdmin(user)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md shadow-sm">
          <CardHeader className="items-center text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldAlert className="size-6" />
            </div>
            <CardTitle className="pt-2 text-xl font-semibold tracking-tight">
              {t('auth.adminGuard.accessRequiredTitle')}
            </CardTitle>
            <CardDescription>{forbiddenDescription}</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/$lang" params={{ lang }}>
                {t('auth.adminGuard.returnToSupportChat')}
              </Link>
            </Button>
            {!user ? (
              <Button asChild>
                <Link
                  to="/$lang/sign-in"
                  params={{ lang }}
                  search={{
                    redirect: redirectTo.startsWith(`/${lang}/`)
                      ? redirectTo
                      : `/${lang}${redirectTo}`,
                  }}
                >
                  {t('common.signIn')}
                </Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children(user)}</>;
}
