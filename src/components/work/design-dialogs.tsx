'use client';

import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CATEGORIES, categoryKey } from '@/lib/categories';
import { errMsg, apiFetch } from '@/lib/api-client';
import { MAX_PHOTO_MB, prepareDesignPhoto } from '@/lib/image';
import type { Design } from '@/services/design.service';
import { useApp } from './provider';
import { FormScreen } from './form-screen';
import { NumberField, initialCustomNo } from './number-field';

export type { Design };

interface UploadUrls { photoKey: string; thumbKey: string; photoUploadUrl: string; thumbUploadUrl: string }

/**
 * Add a design (photo required) or replace one's photo — a full screen, not a pop-up. The number is
 * automatic (shown in the header) with a Custom option; the photo is a big tap-to-choose area that
 * shows the picture once chosen. The photo is shrunk in the browser and uploaded straight to R2.
 */
export function DesignFormDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: Design | null;
  onSaved: (d: Design) => void;
}) {
  const { t, refreshNumber } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [customNo, setCustomNo] = useState<string | null>(null);
  const [category, setCategory] = useState('none');
  const [saving, setSaving] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setCustomNo(editing ? editing.design_no : initialCustomNo('design'));
    setCategory(editing?.category ? String(editing.category) : 'none');
    setInputKey((k) => k + 1);
    if (!editing) refreshNumber('design');
  }, [open, editing, refreshNumber]);

  const clearFile = () => { setFile(null); setInputKey((k) => k + 1); };

  const pickFile = (f: File | null) => {
    if (f && f.size > MAX_PHOTO_MB * 1024 * 1024) {
      toast.error(`${t('imageTooLarge')} (${MAX_PHOTO_MB} MB)`);
      clearFile();
      return;
    }
    setFile(f);
  };

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const shown = preview ?? editing?.photoUrl ?? null;
  const custom = customNo !== null;
  const numberChanged = !!editing && !!customNo?.trim() && customNo.trim() !== editing.design_no;
  const categoryChanged = !!editing && category !== String(editing.category ?? 'none');
  // Adding needs a photo; editing needs a changed number, category or a new photo.
  const canSave = (editing ? !!file || numberChanged || categoryChanged : !!file) && !(custom && !customNo.trim());

  const save = async () => {
    if (!file && !editing) { toast.error(t('photoRequired')); return; }
    if (!file && editing && !numberChanged && !categoryChanged) { onOpenChange(false); return; }
    if (custom && !customNo!.trim()) { toast.error(t('typeYourNumber')); return; }
    setSaving(true);
    try {
      let keys: { photoKey: string; thumbKey: string } | null = null;
      if (file) {
        const { photo, thumb } = await prepareDesignPhoto(file);
        const urls = await apiFetch<UploadUrls>('/api/designs/upload-url', { method: 'POST', body: JSON.stringify({ contentType: 'image/jpeg' }) });
        const put = (url: string, blob: Blob) => fetch(url, { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg' } });
        const [a, b] = await Promise.all([put(urls.photoUploadUrl, photo), put(urls.thumbUploadUrl, thumb)]);
        if (!a.ok || !b.ok) throw new Error('Photo upload failed. Please try again.');
        keys = { photoKey: urls.photoKey, thumbKey: urls.thumbKey };
      }
      const typedNo = customNo?.trim();
      const body = JSON.stringify({
        ...(keys ?? {}),
        ...(typedNo && (!editing || typedNo !== editing.design_no) ? { designNo: typedNo } : {}),
        ...(!editing || categoryChanged ? { category: category === 'none' ? null : Number(category) } : {}),
      });
      const saved = editing
        ? await apiFetch<Design>(`/api/designs/${editing.id}`, { method: 'PATCH', body })
        : await apiFetch<Design>('/api/designs', { method: 'POST', body });
      toast.success(`${t('saved')}: ${saved.design_no}`);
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
        {saving ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />{file ? t('uploading') : t('save')}</> : t('save')}
      </Button>
    </div>
  );

  return (
    <FormScreen title={editing ? t('changePhoto') : t('newDesign')} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      <div className="mb-4">
        <NumberField kind="design" label={t('designNumber')} active={open} renaming={!!editing} customNo={customNo} onCustomNoChange={setCustomNo} />
      </div>
      <div className="mb-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('category')}</p>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-10 w-full" aria-label={t('category')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('noCategory')}</SelectItem>
            {CATEGORIES.map((c) => <SelectItem key={c} value={String(c)}>{t(categoryKey(c))}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('designImage')}{editing ? '' : ' *'}</p>
      <label className="relative block cursor-pointer">
        <input key={inputKey} type="file" accept="image/*" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
        {shown ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={shown} alt="" className="t-shadow-sm aspect-[4/3] w-full rounded-[4px] border border-border object-cover" />
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-card text-muted-foreground">
            <ImagePlus className="h-8 w-8" />
            <span className="text-sm font-medium">{t('designImage')}</span>
            <span className="text-xs">{t('imageMax')} {MAX_PHOTO_MB} MB</span>
          </div>
        )}
        {file && (
          <button
            type="button" onClick={(e) => { e.preventDefault(); clearFile(); }} title={t('removeImage')} aria-label={t('removeImage')}
            className="t-shadow-sm absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-border bg-background text-muted-foreground hover:text-destructive"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </label>
      {editing?.photoUrl && !file && <p className="mt-2 text-xs text-muted-foreground">{t('replaceHint')}</p>}
    </FormScreen>
  );
}
