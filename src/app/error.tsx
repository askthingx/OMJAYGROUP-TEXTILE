'use client';

import { useT } from '@/components/ui/language-provider';
import { button } from '@/components/ui/styles';

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useT();
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="mb-4 text-xl font-bold">{t('somethingWrong')}</h1>
        <button type="button" onClick={reset} className={button}>{t('tryAgain')}</button>
      </div>
    </main>
  );
}
