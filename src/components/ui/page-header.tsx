'use client';

import Link from 'next/link';
import { Icon } from './icons';
import { useT } from './language-provider';
import { iconButton } from './styles';

/** Title row of an inner screen, with the way back to the overview. */
export function PageHeader({ title, subtitle, action, back = '/' }: { title: string; subtitle?: string; action?: React.ReactNode; back?: string }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3">
      <Link href={back} aria-label={t('back')} className={iconButton}>
        <Icon name="back" />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-bold leading-tight">{title}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
