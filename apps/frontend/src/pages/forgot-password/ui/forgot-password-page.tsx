import { Link } from '@tanstack/react-router';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  type ForgotPasswordFormValues,
  createForgotPasswordSchema,
} from '@/features/auth/model/auth-schemas';
import { AuthEmailField } from '@/features/auth/ui/auth-email-field';
import { AuthSubmitButton } from '@/features/auth/ui/auth-submit-button';
import { resolveLanguage } from '@/i18n';
import { useZodForm } from '@/shared/lib/forms';
import { Button } from '@/shared/ui/button';
import { AuthShell } from '@/widgets/auth-shell/ui/auth-shell';

export function ForgotPasswordPage() {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const schema = useMemo(() => createForgotPasswordSchema(t), [t]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useZodForm(schema, {
    defaultValues: { email: '' },
  });

  const onSubmit = (values: ForgotPasswordFormValues) => {
    setSubmittedEmail(values.email);
  };

  return (
    <AuthShell
      title={t('auth.forgotPassword.title')}
      description={t('auth.forgotPassword.description')}
      footer={
        <Link
          to="/$lang/sign-in"
          params={{ lang }}
          className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          {t('auth.forgotPassword.backToSignIn')}
        </Link>
      }
    >
      {submittedEmail ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <CheckCircle2 className="size-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-foreground">
              {t('auth.forgotPassword.sentTitle')}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <Trans
                i18nKey="auth.forgotPassword.sentDescription"
                values={{ email: submittedEmail }}
                components={{
                  strong: <span className="font-medium text-foreground" />,
                }}
              />
            </p>
          </div>
          <Button asChild variant="outline" className="w-full">
            <Link to="/$lang/sign-in" params={{ lang }}>
              {t('auth.forgotPassword.returnToSignIn')}
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <AuthEmailField
            id="forgot-password-email"
            error={errors.email?.message}
            {...register('email')}
          />

          <AuthSubmitButton
            isPending={isSubmitting}
            pendingText={t('auth.forgotPassword.submitting')}
          >
            {t('auth.forgotPassword.submit')}
          </AuthSubmitButton>
        </form>
      )}
    </AuthShell>
  );
}
