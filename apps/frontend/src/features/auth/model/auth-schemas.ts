import { AUTH_VALIDATION_LIMITS, PASSWORD_COMPLEXITY_REGEX } from '@semcache/shared-dtos';
import type { TFunction } from 'i18next';
import { z } from 'zod';
import { createAuthFieldSchemas } from '@/shared/lib/forms';

export { AUTH_VALIDATION_LIMITS, PASSWORD_COMPLEXITY_REGEX };

export function createSignInSchema(t: TFunction) {
  const fieldSchemas = createAuthFieldSchemas(t);
  return z.object({
    email: fieldSchemas.email.max(
      AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH,
      t('auth.validation.emailMaxLength', { max: AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH }),
    ),
    password: z
      .string()
      .min(AUTH_VALIDATION_LIMITS.PASSWORD_LOGIN_MIN_LENGTH, t('auth.validation.passwordRequired'))
      .max(
        AUTH_VALIDATION_LIMITS.PASSWORD_MAX_LENGTH,
        t('auth.validation.passwordMaxLength', { max: AUTH_VALIDATION_LIMITS.PASSWORD_MAX_LENGTH }),
      ),
  });
}

export function createSignUpSchema(t: TFunction) {
  const fieldSchemas = createAuthFieldSchemas(t);
  return z
    .object({
      email: fieldSchemas.email.max(
        AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH,
        t('auth.validation.emailMaxLength', { max: AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH }),
      ),
      password: z
        .string()
        .min(
          AUTH_VALIDATION_LIMITS.PASSWORD_MIN_LENGTH,
          t('auth.validation.passwordMinLength', {
            min: AUTH_VALIDATION_LIMITS.PASSWORD_MIN_LENGTH,
          }),
        )
        .max(
          AUTH_VALIDATION_LIMITS.PASSWORD_MAX_LENGTH,
          t('auth.validation.passwordMaxLength', {
            max: AUTH_VALIDATION_LIMITS.PASSWORD_MAX_LENGTH,
          }),
        )
        .regex(PASSWORD_COMPLEXITY_REGEX, t('auth.validation.passwordComplexity')),
      confirmPassword: z.string().min(1, t('auth.validation.confirmPasswordRequired')),
    })
    .refine((values) => values.password === values.confirmPassword, {
      path: ['confirmPassword'],
      message: t('auth.validation.passwordsMismatch'),
    });
}

export function createForgotPasswordSchema(t: TFunction) {
  const fieldSchemas = createAuthFieldSchemas(t);
  return z.object({
    email: fieldSchemas.email.max(
      AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH,
      t('auth.validation.emailMaxLength', { max: AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH }),
    ),
  });
}

export function createProfileSchema(t: TFunction) {
  const fieldSchemas = createAuthFieldSchemas(t);
  return z.object({
    email: fieldSchemas.email.max(
      AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH,
      t('auth.validation.emailMaxLength', { max: AUTH_VALIDATION_LIMITS.EMAIL_MAX_LENGTH }),
    ),
    password: z
      .string()
      .optional()
      .refine(
        (val) => !val || val.length === 0 || PASSWORD_COMPLEXITY_REGEX.test(val),
        t('auth.validation.passwordProfileComplexity'),
      ),
  });
}

export type SignInFormValues = z.infer<ReturnType<typeof createSignInSchema>>;
export type SignUpFormValues = z.infer<ReturnType<typeof createSignUpSchema>>;
export type ForgotPasswordFormValues = z.infer<ReturnType<typeof createForgotPasswordSchema>>;
export type ProfileFormValues = z.infer<ReturnType<typeof createProfileSchema>>;
