import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthField } from '@/features/auth/ui/auth-field';
import { PasswordInput } from '@/features/auth/ui/password-input';

export interface AuthPasswordFieldProps extends Omit<React.ComponentProps<'input'>, 'id' | 'type'> {
  id: string;
  label?: string;
  error?: string;
  children?: ReactNode;
}

const lockIcon = <Lock className="size-3.5 text-muted-foreground" />;

export function AuthPasswordField({
  id,
  label,
  error,
  children,
  ...inputProps
}: AuthPasswordFieldProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <AuthField
        id={id}
        label={label ?? t('auth.fields.passwordLabel')}
        icon={lockIcon}
        error={error}
      >
        <PasswordInput id={id} aria-invalid={Boolean(error) || undefined} {...inputProps} />
      </AuthField>
      {children}
    </div>
  );
}
