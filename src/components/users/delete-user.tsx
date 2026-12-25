'use client';

import { Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { removeUser } from '@/app/(app)/users/actions';
import { Button } from '@/components/ui/button';
import { useT } from '@/components/ui/language-provider';
import { ConfirmDelete } from '@/components/work/confirm-delete';

/** The delete button of a user row, with the same confirmation as every other delete. */
export function DeleteUser({ id, name }: { id: string; name: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, startTransition] = useTransition();
  const confirm = () => startTransition(async () => {
    const data = new FormData();
    data.set('id', id);
    if ((await removeUser(data)) === 'hasRecords') toast.error(t('userHasRecords'));
    setOpen(false);
  });

  return (
    <>
      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`${t('delete')} ${name}`} title={t('delete')} onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
      <ConfirmDelete open={open} what={`${name}: ${t('deleteQuestion')}`} busy={busy} onCancel={() => setOpen(false)} onConfirm={confirm} />
    </>
  );
}
