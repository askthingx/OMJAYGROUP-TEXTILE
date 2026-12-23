'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from 'react';
import type { FormState } from '@/validators/common';
import { useT } from './language-provider';
import { button } from './styles';

const FieldErrors = createContext<NonNullable<FormState>['fields']>(undefined);
export const useFieldError = (name?: string) => {
  const errors = useContext(FieldErrors);
  return name ? errors?.[name] : undefined;
};

const snapshot = (form: HTMLFormElement) => new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();

/**
 * True once any value differs from what the form opened with, and false again if it is put back.
 * Watches the page as well as typing, because custom checkboxes and lists do not send input events.
 */
function useChanged(form: React.RefObject<HTMLFormElement | null>, savedState: unknown) {
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const node = form.current;
    if (!node) return;
    let initial: string | null = null;
    let frame = 0;
    const compare = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (initial !== null) setChanged(snapshot(node) !== initial); });
    };
    // Taken a moment later, once custom controls have added their inputs.
    const timer = setTimeout(() => { initial = snapshot(node); setChanged(false); }, 100);
    const observer = new MutationObserver(compare);
    observer.observe(node, { subtree: true, childList: true, characterData: true, attributes: true });
    node.addEventListener('input', compare);
    node.addEventListener('change', compare);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      node.removeEventListener('input', compare);
      node.removeEventListener('change', compare);
    };
    // A saved form starts again from its new values.
  }, [form, savedState]);
  return changed;
}

/** A form bound to a server action. Keeps what was typed when the server refuses, and blocks double sends. */
export function ActionForm({ action, submitLabel, pendingLabel, className, requireChange = true, children }: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
  /** The button stays grey until something is changed. Off for sign in, where nothing is being edited. */
  requireChange?: boolean;
  /** Pass a function to place the submit button yourself; otherwise it goes last. */
  children: React.ReactNode | ((submit: React.ReactNode) => React.ReactNode);
}) {
  const t = useT();
  const [state, send, pending] = useActionState(action, null);
  const place = typeof children === 'function';
  const form = useRef<HTMLFormElement>(null);
  const changed = useChanged(form, state?.ok ? state : null);
  const submit = (
    <button type="submit" disabled={pending || (requireChange && !changed)} className={`${button} disabled:bg-none disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 ${place ? 'w-full' : 'col-span-full justify-self-start'}`}>
      {pending ? (pendingLabel ?? '…') : submitLabel}
    </button>
  );
  return (
    <form
      ref={form}
      action={send}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => send(data));
      }}
      className={className}
    >
      <FieldErrors value={state?.fields}>{place ? children(submit) : children}</FieldErrors>
      {state?.error && <p role="alert" className="col-span-full text-xs font-medium text-destructive">{t(state.error)}</p>}
      {state?.ok && <p role="status" className="col-span-full text-xs font-medium text-[var(--tx-ok)]">{t('saved')}</p>}
      {!place && submit}
    </form>
  );
}
