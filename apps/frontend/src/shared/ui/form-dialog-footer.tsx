import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { DialogFooter } from '@/shared/ui/dialog';

export interface FormDialogFooterProps {
  onCancel: () => void;
  isSubmitting: boolean;
  submitLabel: ReactNode;
  submittingLabel: ReactNode;
  cancelDisabled?: boolean;
}

export function FormDialogFooter({
  onCancel,
  isSubmitting,
  submitLabel,
  submittingLabel,
  cancelDisabled = false,
}: FormDialogFooterProps) {
  const { t } = useTranslation();

  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onCancel} disabled={cancelDisabled}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>{submittingLabel}</span>
          </>
        ) : (
          <span>{submitLabel}</span>
        )}
      </Button>
    </DialogFooter>
  );
}
