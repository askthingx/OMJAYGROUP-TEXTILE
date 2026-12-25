'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useApp } from '@/components/work/provider';
import { useT } from './language-provider';

/** The top bar of an inner screen: the way back, the business's name and the screen's title. */
export function PageHeader({ title, back = '/', actionsId }: { title: string; back?: string; /** An empty spot at the right for a screen's own button. */ actionsId?: string }) {
  const t = useT();
  const router = useRouter();
  const { companyName } = useApp();
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background">
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-3 py-2 sm:py-4">
          <Button variant="ghost" size="icon" className="-ml-2 shrink-0" onClick={() => router.push(back)} aria-label={t('back')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="mb-0.5 truncate text-xs font-medium leading-tight text-muted-foreground">{companyName}</p>
            <h1 className="truncate text-base font-semibold leading-tight tracking-tight">{title}</h1>
          </div>
          {actionsId && <div id={actionsId} />}
        </div>
      </div>
    </header>
  );
}
