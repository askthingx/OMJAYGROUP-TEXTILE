'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errMsg, apiFetch } from '@/lib/api-client';
import { MOBILE_MESSAGE, MOBILE_RE } from '@/lib/rules';
import type { Party } from '@/services/party.service';
import { useApp } from './provider';
import { FormScreen } from './form-screen';
import { clearDraft, draftKey, readDraft, useDraftWriter } from './use-draft';

export type { Party };

/** Add / edit one party — a full screen, not a pop-up. Name and mobile are required; GST is optional and last. */
export function PartyFormDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: Party | null;
  onSaved: (p: Party) => void;
}) {
  const { t } = useApp();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [gst, setGst] = useState('');
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  // A new client keeps what was typed if the form is closed and opened again.
  const dKey = !editing ? draftKey('party') : null;
  const armed = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (dKey) armed.current = true;
    const d = editing ? null : readDraft<{ name: string; mobile: string; address: string; gst: string }>(dKey);
    setName(editing?.name ?? d?.name ?? '');
    setMobile(editing?.mobile ?? d?.mobile ?? '');
    setAddress(editing?.address ?? d?.address ?? '');
    setGst(editing?.gst ?? d?.gst ?? '');
    setTouched(false);
  }, [open, editing, dKey]);
  useDraftWriter(dKey, open, { name, mobile, address, gst }, armed);

  const mobileError = mobile.length > 0 && !MOBILE_RE.test(mobile)
    ? (mobile[0] && !/[6-9]/.test(mobile[0]) ? t('mobileRule') : MOBILE_MESSAGE)
    : '';
  const canSave = name.trim().length > 0 && MOBILE_RE.test(mobile);

  const save = async () => {
    setTouched(true);
    if (!name.trim()) { toast.error(`${t('name')} *`); return; }
    if (!MOBILE_RE.test(mobile)) { toast.error(`${t('mobile')}: ${t('mobileRule')}`); return; }
    setSaving(true);
    try {
      const body = JSON.stringify({ name, mobile, address, gst });
      const saved = editing
        ? await apiFetch<Party>(`/api/parties/${editing.id}`, { method: 'PATCH', body })
        : await apiFetch<Party>('/api/parties', { method: 'POST', body });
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

  const field = 'h-9 rounded-xl text-xs sm:text-sm';

  return (
    <FormScreen keepsDraft={!editing} title={editing ? t('editParty') : t('newParty')} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="f-p-name" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('name')} *</Label>
          <Input id="f-p-name" className={field} value={name} maxLength={150} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !name.trim()} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-p-mobile" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('mobile')} *</Label>
          <Input id="f-p-mobile" className={`${field} tabular-nums`} inputMode="numeric" maxLength={10} placeholder={t('mobileHint')} value={mobile} aria-invalid={!!mobileError} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} />
          {mobileError && <p className="text-xs text-destructive">{mobileError}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-p-address" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('address')}</Label>
          <Input id="f-p-address" className={field} value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-p-gst" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('gst')}</Label>
          <Input id="f-p-gst" className={`${field} uppercase`} maxLength={15} placeholder="24ABCDE1234F1Z5" value={gst} onChange={(e) => setGst(e.target.value.toUpperCase())} />
        </div>
      </div>
    </FormScreen>
  );
}
