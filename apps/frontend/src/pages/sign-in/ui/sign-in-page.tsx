import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { createSignInSchema, type SignInFormValues } from '@/features/auth/model/auth-schemas';
import { useSignInMutation } from '@/features/auth/model/use-auth';
import { AuthEmailField } from '@/features/auth/ui/auth-email-field';
import { AuthErrorAlert } from '@/features/auth/ui/auth-error-alert';
import { AuthPasswordField } from '@/features/auth/ui/auth-password-field';
import { AuthSubmitButton } from '@/features/auth/ui/auth-submit-button';
import { resolveLanguage } from '@/i18n';
import { getAuthServerError } from '@/shared/api/api-client';
import { useZodForm } from '@/shared/lib/forms';
import { AuthShell } from '@/widgets/auth-shell/ui/auth-shell';

export function SignInPage() {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const navigate = useNavigate();
  const search = useSearch({ from: '/$lang/sign-in' });
  const signInMutation = useSignInMutation();

  const schema = useMemo(() => createSignInSchema(t), [t]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useZodForm(schema, {
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values: SignInFormValues) => {
    try {
      await signInMutation.mutateAsync(values);
      if (search.redirect && search.redirect.startsWith('/') && !search.redirect.startsWith('//')) {
        await navigate({ href: search.redirect });
      } else {
        await navigate({ to: '/$lang', params: { lang } });
      }
    } catch {
      // Error state is rendered inline via signInMutation.error.
    }
  };

  const serverError = getAuthServerError(
    signInMutation.error,
    t('auth.signIn.serverErrorFallback'),
  );

  return (
    <AuthShell
      title={t('auth.signIn.title')}
      description={t('auth.signIn.description')}
      footer={
        <span>
          <Trans
            i18nKey="auth.signIn.footer"
            components={{
              link: (
                <Link
                  to="/$lang/sign-up"
                  params={{ lang }}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                />
              ),
            }}
          />
        </span>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <AuthErrorAlert message={serverError} />

        <AuthEmailField id="sign-in-email" error={errors.email?.message} {...register('email')} />

        <div className="space-y-1.5">
          <AuthPasswordField
            id="sign-in-password"
            autoComplete="current-password"
            placeholder={t('auth.signIn.passwordPlaceholder')}
            error={errors.password?.message}
            {...register('password')}
          />
          <div className="flex justify-end">
            <Link
              to="/$lang/forgot-password"
              params={{ lang }}
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              {t('auth.signIn.forgotPassword')}
            </Link>
          </div>
        </div>

        <AuthSubmitButton
          isPending={signInMutation.isPending}
          pendingText={t('auth.signIn.submitting')}
        >
          {t('auth.signIn.submit')}
        </AuthSubmitButton>
      </form>
    </AuthShell>
  );
}
