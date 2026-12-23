'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDiscard } from '@/components/work/confirm-delete';

const snapshot = (form: HTMLFormElement) => new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();

/**
 * Asks before changes in a form are lost: a link (back arrow, Cancel), the browser's Back, a reload,
 * or whatever the caller passes to `leave`. Put `field` as the ref of any input inside the form.
 */
export function useUnsavedGuard() {
  const router = useRouter();
  const form = useRef<HTMLFormElement | null>(null);
  const initial = useRef<string | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);

  const field = useCallback((node: HTMLInputElement | null) => { form.current = node?.form ?? null; }, []);
  const dirty = () => Boolean(form.current && initial.current !== null && snapshot(form.current) !== initial.current);
  const leave = (go: () => void) => { if (dirty()) setPending(() => go); else go(); };

  useEffect(() => {
    // Taken a moment after mount, once the checkboxes and the role list have added their inputs.
    const timer = setTimeout(() => { if (form.current) initial.current = snapshot(form.current); }, 100);

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest('a[href]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || !dirty()) return;
      event.preventDefault();
      event.stopPropagation();
      setPending(() => () => router.push(link.getAttribute('href')!));
    };
    const onUnload = (event: BeforeUnloadEvent) => { if (dirty()) event.preventDefault(); };
    // The browser's Back, where the Navigation API lets it be stopped.
    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    const onNavigate = (event: Event) => {
      if ((event as Event & { navigationType: string }).navigationType !== 'traverse' || !event.cancelable || !dirty()) return;
      event.preventDefault();
      setPending(() => () => window.history.back());
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    navigation?.addEventListener('navigate', onNavigate);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
      navigation?.removeEventListener('navigate', onNavigate);
    };
  }, [router]);

  const dialog = (
    <ConfirmDiscard
      open={Boolean(pending)}
      onKeep={() => setPending(null)}
      onDiscard={() => {
        initial.current = null; // nothing left to protect
        setPending(null);
        pending?.();
      }}
    />
  );
  return { field, leave, dialog };
}
