import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { type AdminSectionId, parseAdminSection } from '@/features/admin/ui/admin-sidebar';
import { OperatorAdminWorkspace } from '@/features/admin/ui/operator-admin-workspace';
import { AdminAccessGuard } from '@/features/auth/ui/admin-access-guard';
import { resolveLanguage } from '@/i18n';

export function OperatorAdminPage() {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { section?: unknown } | undefined;
  const activeSection = parseAdminSection(search?.section);

  const handleSectionChange = (section: AdminSectionId) => {
    void navigate({
      to: '/$lang/admin',
      params: { lang },
      search: section === 'overview' ? {} : { section },
    });
  };

  return (
    <AdminAccessGuard
      title={t('admin.pageTitle')}
      forbiddenDescription={t('admin.forbiddenDescription')}
      redirectTo="/admin"
    >
      {(user) => (
        <OperatorAdminWorkspace
          user={user}
          initialSection={activeSection}
          onSectionChange={handleSectionChange}
        />
      )}
    </AdminAccessGuard>
  );
}
