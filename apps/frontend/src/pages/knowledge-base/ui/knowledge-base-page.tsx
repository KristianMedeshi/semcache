import { useTranslation } from 'react-i18next';
import { AdminAccessGuard } from '@/features/auth/ui/admin-access-guard';
import { KnowledgeBaseWorkspace } from '@/features/knowledge-base/ui/knowledge-base-workspace';

export function KnowledgeBasePage() {
  const { t } = useTranslation();

  return (
    <AdminAccessGuard
      title={t('knowledgeBase.pageTitle')}
      forbiddenDescription={t('knowledgeBase.forbiddenDescription')}
      redirectTo="/knowledge-base"
    >
      {(user) => <KnowledgeBaseWorkspace user={user} />}
    </AdminAccessGuard>
  );
}
