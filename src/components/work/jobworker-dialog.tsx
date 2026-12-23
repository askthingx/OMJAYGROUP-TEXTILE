'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errMsg, apiFetch } from '@/lib/api-client';
import { MOBILE_MESSAGE, MOBILE_RE } from '@/lib/rules';
import { JOB_GROUPS } from '@/lib/jobwork';
import { sectionDef } from '@/lib/sections';
import type { Jobworker } from '@/services/jobworker.service';
import { useApp } from './provider';
import { FormScreen } from './form-screen';
import { clearDraft, draftKey, readDraft, useDraftWriter } from './use-draft';
import { MultiSelect } from './multi-select';

export type { Jobworker };

/** Add / edit one jobwork person: name, firm, mobile, and the steps (Production, Stitch, Value Add) they do. */
export function JobworkerFormDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: Jobworker | null;
  onSaved: (j: Jobworker) => void;
}) {
  const { t, sectionName } = useApp();
  const [name, setName] = useState('');
  const [firm, setFirm] = useState('');
  const [mobile, setMobile] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  // A new person keeps what was typed if the form is closed and opened again.
  const dKey = !editing ? draftKey('jobworker') : null;
  const armed = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (dKey) armed.current = true;
    const d = editing ? null : readDraft<{ name: string; firm: string; mobile: string; types: string[] }>(dKey);
    setName(editing?.name ?? d?.name ?? '');
    setFirm(editing?.firm_name ?? d?.firm ?? '');
    setMobile(editing?.mobile ?? d?.mobile ?? '');
    setTypes(editing?.types ?? d?.types ?? []);
    setTouched(false);
  }, [open, editing, dKey]);
  useDraftWriter(dKey, open, { name, firm, mobile, types }, armed);

  const mobileError = mobile.length > 0 && !MOBILE_RE.test(mobile)
    ? (mobile[0] && !/[6-9]/.test(mobile[0]) ? t('mobileRule') : MOBILE_MESSAGE)
    : '';
  const canSave = name.trim().length > 0 && firm.trim().length > 0 && MOBILE_RE.test(mobile) && types.length > 0;

  const save = async () => {
    setTouched(true);
    if (!canSave) { toast.error(t('failed')); return; }
    setSaving(true);
    try {
      const body = JSON.stringify({ name, firmName: firm, mobile, types });
      const saved = editing
        ? await apiFetch<Jobworker>(`/api/jobworkers/${editing.id}`, { method: 'PATCH', body })
        : await apiFetch<Jobworker>('/api/jobworkers', { method: 'POST', body });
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
  const label = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';

  return (
    <FormScreen keepsDraft={!editing} title={editing ? t('editJobworker') : t('newJobworker')} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="f-j-name" className={label}>{t('name')} *</Label>
          <Input id="f-j-name" className={field} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !name.trim()} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-j-firm" className={label}>{t('firmName')} *</Label>
          <Input id="f-j-firm" className={field} value={firm} maxLength={150} onChange={(e) => setFirm(e.target.value)} aria-invalid={touched && !firm.trim()} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-j-mobile" className={label}>{t('mobile')} *</Label>
          <Input id="f-j-mobile" className={`${field} tabular-nums`} inputMode="numeric" maxLength={10} placeholder={t('mobileHint')} value={mobile} aria-invalid={!!mobileError} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} />
          {mobileError && <p className="text-xs text-destructive">{mobileError}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-j-types" className={label}>{t('jobType')} *</Label>
          <MultiSelect
            id="f-j-types" value={types} onChange={setTypes} placeholder={t('pickTypes')} invalid={touched && types.length === 0}
            options={JOB_GROUPS.map((g) => ({ value: g, label: sectionName(g, sectionDef(g).labelKey) }))}
          />
          <p className="text-xs text-muted-foreground">{t('jobTypeHint')}</p>
        </div>
      </div>
    </FormScreen>
  );
}
