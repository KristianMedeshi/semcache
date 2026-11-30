import type { UserResponseDto } from '@semcache/shared-dtos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { updateUserProfile } from '@/features/auth/api/auth.client';
import { createProfileSchema, type ProfileFormValues } from '@/features/auth/model/auth-schemas';
import { AuthEmailField } from '@/features/auth/ui/auth-email-field';
import { AuthErrorAlert } from '@/features/auth/ui/auth-error-alert';
import { AuthPasswordField } from '@/features/auth/ui/auth-password-field';
import { PasswordChecklist } from '@/features/auth/ui/password-checklist';
import { getAuthServerError } from '@/shared/api/api-client';
import { queryKeys } from '@/shared/api/query-client';
import { useZodForm } from '@/shared/lib/forms';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';

export interface ProfileSettingsDialogProps {
  user: UserResponseDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProfileSettingsDialog({ user, open, onOpenChange }: ProfileSettingsDialogProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const schema = useMemo(() => createProfileSchema(t), [t]);

  const updateMutation = useMutation({
    mutationFn: (values: ProfileFormValues) =>
      updateUserProfile(user.id, {
        email: values.email !== user.email ? values.email : undefined,
        password: values.password && values.password.length > 0 ? values.password : undefined,
      }),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.auth.me(), updated);
      toast.success(t('auth.profile.updatedToast'));
      onOpenChange(false);
    },
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useZodForm(schema, {
    defaultValues: {
      email: user.email,
      password: '',
    },
  });

  useEffect(() => {
    if (open) {
      reset({ email: user.email, password: '' });
      updateMutation.reset();
    }
  }, [open, user.email, reset]);

  const passwordValue = watch('password') ?? '';
  const serverError = getAuthServerError(
    updateMutation.error,
    t('auth.profile.serverErrorFallback'),
  );

  const onSubmit = async (values: ProfileFormValues) => {
    const emailChanged = values.email !== user.email;
    const passwordProvided = Boolean(values.password && values.password.length > 0);
    if (!emailChanged && !passwordProvided) {
      onOpenChange(false);
      return;
    }
    await updateMutation.mutateAsync(values);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('auth.profile.title')}</DialogTitle>
          <DialogDescription>{t('auth.profile.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <AuthErrorAlert message={serverError} />

          <AuthEmailField id="profile-email" error={errors.email?.message} {...register('email')} />

          <AuthPasswordField
            id="profile-password"
            label={t('auth.profile.newPasswordLabel')}
            autoComplete="new-password"
            placeholder={t('auth.profile.newPasswordPlaceholder')}
            error={errors.password?.message}
            {...register('password')}
          >
            {passwordValue.length > 0 ? <PasswordChecklist password={passwordValue} /> : null}
          </AuthPasswordField>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                t('auth.profile.saveChanges')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
