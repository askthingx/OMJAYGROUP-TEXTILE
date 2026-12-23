'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useApp } from './provider';

const DESKTOP_QUERY = '(min-width: 768px)';

/** True on laptop / tablet widths. The server and the first paint assume a phone. */
function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP_QUERY);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

const FIELD = 'input, textarea, [role="combobox"]';
const NOT_A_FIELD = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden', 'range', 'color']);

/**
 * Enter on a one-line field moves to the next field (like Tab), so a form can be filled from the keyboard.
 * It never submits, never fires inside a text area (Enter is a new line there), never during IME typing, and
 * steps aside when the field handled Enter itself (the design picker, the custom-design box).
 */
function enterToNext(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || NOT_A_FIELD.has(el.type)) return;
  const fields = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FIELD)).filter((f) => {
    const input = f as HTMLInputElement;
    return !input.disabled && !input.readOnly && f.tabIndex !== -1 && f.getClientRects().length > 0 && !NOT_A_FIELD.has(input.type);
  });
  const at = fields.indexOf(el);
  if (at === -1 || at === fields.length - 1) return;
  e.preventDefault();
  fields[at + 1].focus();
}

const usable = (f: HTMLElement) => {
  const input = f as HTMLInputElement;
  return !input.disabled && !input.readOnly && f.tabIndex !== -1 && f.getClientRects().length > 0 && !NOT_A_FIELD.has(input.type);
};

/**
 * Called by a picker right after Enter chose something. The form re-draws (a chosen party becomes a card, a chosen
 * design adds a row above the picker), so whatever now sits in the picker's old place in the tab order is the right
 * next field: the next question, or the new row's pieces box. `after`: the field stays (a dropdown), so go to the one after it.
 */
export function focusSameSlotSoon(from: HTMLElement, after = false) {
  const root = from.closest<HTMLElement>('[data-f-fields]');
  if (!root) return;
  const fields = () => Array.from(root.querySelectorAll<HTMLElement>(FIELD)).filter(usable);
  const at = fields().indexOf(from);
  if (at < 0) return;
  window.setTimeout(() => {
    const next = fields()[at + (after ? 1 : 0)];
    if (next && next !== from) next.focus();
  }, 60);
}

/**
 * Put the cursor in the first field when a form opens (never the Close button). A phone is left alone: focusing there
 * pops the keyboard over the form. The fields may load a moment after the form opens (a spinner first), so it also
 * waits briefly for them, and gives up as soon as the person has focused something themselves.
 */
function useFocusFirstField(root: React.RefObject<HTMLElement | null>, layout: string) {
  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    // The form body can mount a beat after this (dialog portal) and its fields a beat later (loading), so look a few times.
    let tries = 0;
    const id = window.setInterval(() => {
      const el = root.current;
      tries += 1;
      if (el && el.contains(document.activeElement) && document.activeElement !== el) { window.clearInterval(id); return; } // already in a field
      const first = el ? Array.from(el.querySelectorAll<HTMLElement>(FIELD)).find(usable) : undefined;
      if (first) { first.focus(); window.clearInterval(id); }
      else if (tries > 40) window.clearInterval(id);
    }, 75);
    return () => window.clearInterval(id);
  }, [root, layout]);
}

/**
 * The one surface every "add / edit something" form in the module uses (challan, refinish, design,
 * party, team PINs):
 *   - laptop / tablet: a centred pop-up,
 *   - phone (app view): a full page with a back arrow, a scrolling body and a pinned footer.
 * Render it only while open.
 */
export function FormScreen({ title, subtitle, onClose: closeNow, footer, children, cleanSignal, keepsDraft }: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** Change this number when the form was emptied for the next record ("Create & add new"): it counts as untouched again. */
  cleanSignal?: number;
  /** The form keeps what was typed as a draft (a new record), so closing it never asks "discard?". */
  keepsDraft?: boolean;
}) {
  const { t } = useApp();
  const desktop = useIsDesktop();
  const body = useRef<HTMLDivElement>(null);
  useFocusFirstField(body, desktop ? 'dialog' : 'page');

  // Anything typed or picked marks the form as "in progress". Leaving it that way (a tap outside, Esc, the X or the
  // back arrow) asks first, so a stray tap never throws away a half-made challan. An untouched form closes at once.
  const touched = useRef(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => { touched.current = false; }, [cleanSignal]);
  const markTouched = (e: React.SyntheticEvent) => {
    // Keys count too (a party chosen with the arrows and Enter makes no input event), except the ones that only move around.
    if (e.type === 'keydown' && ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes((e as React.KeyboardEvent).key)) return;
    if (e.type === 'click' && !(e.target instanceof HTMLElement && e.target.closest('button, [role="option"], label'))) return;
    touched.current = true;
  };
  const onClose = useCallback(() => { if (touched.current && !keepsDraft) setAsking(true); else closeNow(); }, [closeNow, keepsDraft]);

  // Phone page: Esc closes; lock body scroll behind the overlay. (The pop-up gets both from the dialog.)
  useEffect(() => {
    if (desktop) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) onClose(); /* Esc inside a confirm only closes the confirm */ };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose, desktop]);

  const discard = (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discardQ')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discardHint')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('keepEditing')}</AlertDialogCancel>
          <AlertDialogAction onClick={() => { setAsking(false); closeNow(); }} className="bg-destructive text-white hover:bg-destructive/90">{t('yesDiscard')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (desktop) {
    return (
      <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="flex max-h-[min(88vh,46rem)] flex-col gap-0 overflow-x-clip p-0 sm:max-w-2xl" onOpenAutoFocus={(e) => e.preventDefault()}>
          <div className="border-b border-border px-5 py-4 pr-12">
            <DialogTitle className="text-lg font-bold leading-tight tracking-tight">{title}</DialogTitle>
            <DialogDescription className="sr-only">{title}</DialogDescription>
            {subtitle && <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div>}
          </div>
          <div ref={body} data-f-fields className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4" onKeyDown={enterToNext} onInputCapture={markTouched} onChangeCapture={markTouched} onClickCapture={markTouched} onKeyDownCapture={markTouched}>{children}</div>
          {footer && <div className="min-w-0 overflow-x-clip border-t border-border px-5 py-3">{footer}</div>}
          {discard}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border px-2.5 py-2">
        <button type="button" onClick={onClose} aria-label="Back" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-tight tracking-tight">{title}</h2>
          {subtitle && <div className="text-xs text-muted-foreground">{subtitle}</div>}
        </div>
      </header>
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        <div ref={body} data-f-fields className="mx-auto w-full max-w-lg px-3.5 py-3" onKeyDown={enterToNext} onInputCapture={markTouched} onChangeCapture={markTouched} onClickCapture={markTouched} onKeyDownCapture={markTouched}>{children}</div>
      </div>
      {footer && (
        <div className="border-t border-border bg-background">
          <div className="mx-auto w-full max-w-lg px-3.5 py-2.5">{footer}</div>
        </div>
      )}
      {discard}
    </div>
  );
}
