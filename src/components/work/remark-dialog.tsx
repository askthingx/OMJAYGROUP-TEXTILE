'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useApp } from './provider';

/** Edit (or clear) the remark written when a step was done. */
export function RemarkDialog({ open, title, initial, onClose, onSave }: {
  open: boolean;
  title: string;
  initial: string;
  onClose: () => void;
  onSave: (remark: string) => Promise<void>;
}) {
  const { t } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(initial); }, [open, initial]);

  const save = async () => {
    setBusy(true);
    try { await onSave(text.trim()); onClose(); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="gap-3 p-4 sm:max-w-sm">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="text-xs">{t('remarkHint')}</DialogDescription>
        </DialogHeader>
        <Input
          value={text} maxLength={200} placeholder={t('remark')} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !busy) { e.preventDefault(); void save(); } }}
        />
        <DialogFooter className="flex-row justify-end gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>{t('cancel')}</Button>
          <Button size="sm" disabled={busy || text.trim() === initial.trim()} onClick={save}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
