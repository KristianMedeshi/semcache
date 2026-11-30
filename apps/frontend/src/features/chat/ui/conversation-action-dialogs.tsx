import type { DialogResponseDto } from '@semcache/shared-dtos';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';

export interface ConversationActionDialogsProps {
  renamingDialog: DialogResponseDto | null;
  renameTitle: string;
  onRenameTitleChange: (value: string) => void;
  onCloseRename: () => void;
  onRenameSubmit: (event: FormEvent<HTMLFormElement>) => void;
  deletingDialog: DialogResponseDto | null;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
  isBusy: boolean;
}

export function ConversationActionDialogs({
  renamingDialog,
  renameTitle,
  onRenameTitleChange,
  onCloseRename,
  onRenameSubmit,
  deletingDialog,
  onCloseDelete,
  onConfirmDelete,
  isBusy,
}: ConversationActionDialogsProps) {
  const { t } = useTranslation();

  return (
    <>
      <Dialog
        open={Boolean(renamingDialog)}
        onOpenChange={(open) => {
          if (!open) {
            onCloseRename();
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('chat.dialogs.renameTitle')}</DialogTitle>
            <DialogDescription>{t('chat.dialogs.renameDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={onRenameSubmit} className="space-y-4">
            <Input
              value={renameTitle}
              onChange={(event) => onRenameTitleChange(event.target.value)}
              aria-label={t('chat.dialogs.titleAriaLabel')}
              placeholder={t('chat.dialogs.titlePlaceholder')}
              maxLength={120}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCloseRename}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isBusy || renameTitle.trim().length === 0}>
                {t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deletingDialog)}
        onOpenChange={(open) => {
          if (!open) {
            onCloseDelete();
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('chat.dialogs.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('chat.dialogs.deleteDescription', { title: deletingDialog?.title ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCloseDelete}>
              {t('common.cancel')}
            </Button>
            <Button type="button" variant="destructive" disabled={isBusy} onClick={onConfirmDelete}>
              {t('common.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
