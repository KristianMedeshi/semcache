import { useTranslation } from 'react-i18next';
import { AdminAccessGuard } from '@/features/auth/ui/admin-access-guard';
import { LlmProvidersWorkspace } from '@/features/llm-providers/ui/llm-providers-workspace';

export function LlmProvidersPage() {
  const { t } = useTranslation();

  return (
    <AdminAccessGuard
      title={t('llmProviders.pageTitle')}
      forbiddenDescription={t('llmProviders.forbiddenDescription')}
      redirectTo="/admin/llm-providers"
    >
      {(user) => <LlmProvidersWorkspace user={user} />}
    </AdminAccessGuard>
  );
}
