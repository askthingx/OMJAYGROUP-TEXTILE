'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Fabric } from '@/services/fabric.service';
import { useApp } from './provider';
import { FormScreen } from './form-screen';
import { clearDraft, draftKey, readDraft, useDraftWriter } from './use-draft';

export type { Fabric };

/** Add / edit one fabric: just its name. */
export function FabricFormDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: Fabric | null;
  onSaved: (f: Fabric) => void;
}) {
  const { t } = useApp();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  // A new fabric keeps what was typed if the form is closed and opened again.
  const dKey = !editing ? draftKey('fabric') : null;
  const armed = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (dKey) armed.current = true;
    setName(editing?.name ?? readDraft<{ name: string }>(dKey)?.name ?? '');
  }, [open, editing, dKey]);
  useDraftWriter(dKey, open, { name }, armed);

  const canSave = name.trim().length > 0;

  const save = async () => {
    if (!canSave) { toast.error(`${t('fabricName')} *`); return; }
    setSaving(true);
    try {
      const body = JSON.stringify({ name });
      const saved = editing
        ? await apiFetch<Fabric>(`/api/fabrics/${editing.id}`, { method: 'PATCH', body })
        : await apiFetch<Fabric>('/api/fabrics', { method: 'POST', body });
      clearDraft(dKey);
      toast.success(t('saved'));
      onSaved(saved);
      onOpenChange(false);
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const footer = (
    <div className="flex justify-end">
      <Button className="h-10 min-w-32 rounded-[14px] px-6 text-sm font-semibold" onClick={save} disabled={saving || !canSave}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}{t('save')}
      </Button>
    </div>
  );

  return (
    <FormScreen keepsDraft={!editing} title={editing ? t('editFabric') : t('newFabric')} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      <div className="space-y-1.5">
        <Label htmlFor="f-f-name" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('fabricName')} *</Label>
        <Input
          id="f-f-name" className="h-9 rounded-xl text-xs sm:text-sm" value={name} maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void save(); } }}
        />
      </div>
    </FormScreen>
  );
}
