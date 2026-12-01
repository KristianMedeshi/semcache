import { zodResolver } from '@hookform/resolvers/zod';
import { AUTH_VALIDATION_LIMITS } from '@semcache/shared-dtos';
import type { TFunction } from 'i18next';
import { useForm, type FieldValues, type UseFormProps, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';

export function createAuthFieldSchemas(t: TFunction) {
  return {
    email: z
      .string()
      .trim()
      .email(t('auth.validation.invalidEmail'))
      .max(
        AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH,
        t('auth.validation.emailMaxLength', { max: AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH }),
      ),
    password: z.string().min(8, t('auth.validation.passwordMinLength', { min: 8 })),
  };
}

/**
 * Typed helper around React Hook Form's `useForm` pre-wired with `zodResolver`.
 */
export function useZodForm<TSchema extends z.ZodType<FieldValues, FieldValues>>(
  schema: TSchema,
  options?: Omit<UseFormProps<z.input<TSchema>, unknown, z.output<TSchema>>, 'resolver'>,
): UseFormReturn<z.input<TSchema>, unknown, z.output<TSchema>> {
  return useForm<z.input<TSchema>, unknown, z.output<TSchema>>({
    ...options,
    resolver: zodResolver(schema),
  });
}
