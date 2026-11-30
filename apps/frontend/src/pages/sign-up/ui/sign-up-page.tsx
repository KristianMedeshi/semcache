import { Link, useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { createSignUpSchema, type SignUpFormValues } from '@/features/auth/model/auth-schemas';
import { useSignUpMutation } from '@/features/auth/model/use-auth';
import { AuthEmailField } from '@/features/auth/ui/auth-email-field';
import { AuthErrorAlert } from '@/features/auth/ui/auth-error-alert';
import { AuthPasswordField } from '@/features/auth/ui/auth-password-field';
import { AuthSubmitButton } from '@/features/auth/ui/auth-submit-button';
import { PasswordChecklist } from '@/features/auth/ui/password-checklist';
import { resolveLanguage } from '@/i18n';
import { getAuthServerError } from '@/shared/api/api-client';
import { useZodForm } from '@/shared/lib/forms';
import { AuthShell } from '@/widgets/auth-shell/ui/auth-shell';

export function SignUpPage() {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const navigate = useNavigate();
  const signUpMutation = useSignUpMutation();

  const schema = useMemo(() => createSignUpSchema(t), [t]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useZodForm(schema, {
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const passwordValue = watch('password');

  const onSubmit = async (values: SignUpFormValues) => {
    try {
      await signUpMutation.mutateAsync({
        email: values.email,
        password: values.password,
      });
      await navigate({ to: '/$lang', params: { lang } });
    } catch {
      // Error state is rendered inline via signUpMutation.error.
    }
  };

  const serverError = getAuthServerError(
    signUpMutation.error,
    t('auth.signUp.serverErrorFallback'),
  );

  return (
    <AuthShell
      title={t('auth.signUp.title')}
      description={t('auth.signUp.description')}
      footer={
        <span>
          <Trans
            i18nKey="auth.signUp.footer"
            components={{
              link: (
                <Link
                  to="/$lang/sign-in"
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

        <AuthEmailField id="sign-up-email" error={errors.email?.message} {...register('email')} />

        <AuthPasswordField
          id="sign-up-password"
          autoComplete="new-password"
          placeholder={t('auth.signUp.passwordPlaceholder')}
          error={errors.password?.message}
          {...register('password')}
        >
          <PasswordChecklist password={passwordValue} />
        </AuthPasswordField>

        <AuthPasswordField
          id="sign-up-confirm-password"
          label={t('auth.fields.confirmPasswordLabel')}
          autoComplete="new-password"
          placeholder={t('auth.signUp.confirmPasswordPlaceholder')}
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <AuthSubmitButton
          isPending={signUpMutation.isPending}
          pendingText={t('auth.signUp.submitting')}
        >
          {t('auth.signUp.submit')}
        </AuthSubmitButton>
      </form>
    </AuthShell>
  );
}
