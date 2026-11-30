import { Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AuthField } from '@/features/auth/ui/auth-field';
import { Input } from '@/shared/ui/input';

export interface AuthEmailFieldProps extends Omit<React.ComponentProps<'input'>, 'id' | 'type'> {
  id: string;
  error?: string;
}

const emailIcon = <Mail className="size-3.5 text-muted-foreground" />;

export function AuthEmailField({ id, error, ...inputProps }: AuthEmailFieldProps) {
  const { t } = useTranslation();

  return (
    <AuthField id={id} label={t('auth.fields.emailLabel')} icon={emailIcon} error={error}>
      <Input
        id={id}
        type="email"
        autoComplete="email"
        placeholder={t('auth.fields.emailPlaceholder')}
        aria-invalid={Boolean(error) || undefined}
        {...inputProps}
      />
    </AuthField>
  );
}
