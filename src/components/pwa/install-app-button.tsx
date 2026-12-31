'use client';

import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

/**
 * "Install app" on a sign-in screen. Chrome and Edge offer the install prompt; iPhone and iPad have
 * none, so a click opens a popup with the steps. Nothing shows once the app is opened as installed.
 */
export function InstallAppButton({ label = 'Install app', iosSteps = ['Tap Share in your browser', 'Tap Add to Home Screen', 'Tap to Add'], menuHint = 'Open the browser menu and choose Install app.' }: { label?: string; iosSteps?: string[]; menuHint?: string }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [hint, setHint] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    navigator.serviceWorker?.register('/service-worker.js').catch(() => {});
    // The event often fires before React is ready, so the root layout parks it on window.
    const take = () => setPrompt((window as InstallWindow).__installPrompt ?? null);
    const frame = requestAnimationFrame(() => {
      take();
      // A newer iPad calls itself a Mac, and only its touch screen gives it away.
      setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
      setInstalled(window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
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
    if (ios) return setShowSteps(true);
    if (!prompt) return setHint(true);
    await prompt.prompt();
    await prompt.userChoice;
    // A prompt can be shown only once, whatever the answer.
    (window as InstallWindow).__installPrompt = null;
    setPrompt(null);
  }

  // Nothing to install once it is opened as the app.
  if (installed) return null;
  return (
    <div className="mt-3 grid justify-items-center gap-2">
      <button type="button" onClick={install} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs transition-colors hover:bg-white/10">
        <Download className="size-3.5" />
        {label}
      </button>
      {hint && !prompt && <p role="status" className="text-center text-[11px] leading-relaxed text-muted-foreground">{menuHint}</p>}
      <Dialog open={showSteps} onOpenChange={setShowSteps}>
        <DialogContent aria-describedby={undefined} className="max-w-[17rem] gap-3 p-4 sm:max-w-[17rem]">
          <DialogHeader>
            <DialogTitle className="text-base">{label}</DialogTitle>
          </DialogHeader>
          <ol className="grid list-decimal gap-2 pl-5 text-sm">
            {iosSteps.map((step, index) => (
              <li key={step}>{step}{index === 0 && <Share className="ml-1 inline size-4 align-text-bottom" aria-hidden />}</li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>
    </div>
  );
}
