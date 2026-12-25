'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

/**
 * "Install app" on a sign-in screen. Chrome and Edge offer the install prompt; iPhone and iPad have
 * none, so they get the steps instead. Nothing shows once the app is opened as installed.
 */
export function InstallAppButton({ label = 'Install app', iosHint = 'Tap Share, then Add to Home Screen, to install' }: { label?: string; iosHint?: string }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    navigator.serviceWorker?.register('/service-worker.js').catch(() => {});
    if (window.matchMedia('(display-mode: standalone)').matches) return;

    // The event often fires before React is ready, so the root layout parks it on window.
    const take = () => setPrompt((window as InstallWindow).__installPrompt ?? null);
    const frame = requestAnimationFrame(() => {
      take();
      setShowIosHint(/iphone|ipad|ipod/i.test(navigator.userAgent) && !(navigator as Navigator & { standalone?: boolean }).standalone);
    });
    window.addEventListener('app:installable', take);
    window.addEventListener('appinstalled', take);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('app:installable', take);
      window.removeEventListener('appinstalled', take);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    // A prompt can be shown only once, whatever the answer.
    (window as InstallWindow).__installPrompt = null;
    setPrompt(null);
  }

  if (!prompt && !showIosHint) return null;
  return (
    <div className="mt-5 flex w-full justify-center">
      {prompt ? (
        <button type="button" onClick={install} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-gray-300 px-4 py-1.5 text-xs text-gray-600 transition-colors hover:border-gray-500 hover:text-gray-900">
          <Download className="size-3.5" />
          {label}
        </button>
      ) : (
        <p className="text-center text-[11px] leading-relaxed text-gray-500">{iosHint}</p>
      )}
    </div>
  );
}
