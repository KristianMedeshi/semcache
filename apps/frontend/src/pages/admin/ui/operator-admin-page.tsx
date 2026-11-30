import { useTranslation } from 'react-i18next';
import { OperatorAdminWorkspace } from '@/features/admin/ui/operator-admin-workspace';
import { AdminAccessGuard } from '@/features/auth/ui/admin-access-guard';

export function OperatorAdminPage() {
  const { t } = useTranslation();

  return (
    <AdminAccessGuard
      title={t('admin.pageTitle')}
      forbiddenDescription={t('admin.forbiddenDescription')}
      redirectTo="/admin"
    >
      {(user) => <OperatorAdminWorkspace user={user} />}
    </AdminAccessGuard>
  );
}
