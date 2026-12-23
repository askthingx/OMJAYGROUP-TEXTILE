'use client';

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useApp } from './provider';

/** "Delete this?" confirmation. `what` names the thing (a party name, a design number). */
export function ConfirmDelete({ open, what, busy, remove, onCancel, onConfirm }: {
  open: boolean;
  what: string;
  /** Wording for taking a line out of a form ("Remove this design?") instead of deleting a record. */
  remove?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useApp();
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(remove ? 'removeDesignQ' : 'confirmDelete')}</AlertDialogTitle>
          <AlertDialogDescription>{what}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onCancel}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => { e.preventDefault(); onConfirm(); }}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {t(remove ? 'yesRemove' : 'yesDelete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** "Close without saving?" for a pop-up with something half-done in it (a chosen file, a typed remark). */
export function ConfirmDiscard({ open, onKeep, onDiscard }: { open: boolean; onKeep: () => void; onDiscard: () => void }) {
  const { t } = useApp();
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onKeep(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discardQ')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discardHint')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onKeep}>{t('keepEditing')}</AlertDialogCancel>
          <AlertDialogAction onClick={onDiscard} className="bg-destructive text-white hover:bg-destructive/90">{t('yesDiscard')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
