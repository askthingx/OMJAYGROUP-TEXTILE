import { Clock, Package, Sparkles, TrendingUp, Truck } from 'lucide-react';
import { CountUp } from '@/components/auth/count-up';
import { getT } from '@/lib/language';
import { initialsOf } from '@/lib/sections';
import { companyName } from '@/services/settings.service';

/**
 * Sign in and first password: the business and what the app does on the left, the form on the right,
 * on one pastel page (see .tx-signin). On a phone only the name and the form show.
 */
export async function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const name = await companyName();
  const t = await getT();
  // The dashboard's own figures, with sample values: nothing here is read from the business's records.
  const stats = [
    { icon: Package, label: t('signInStatReceived'), value: 84.2, decimals: 1, suffix: 'k', note: t('signInStatReceivedNote'), trend: true },
    { icon: Truck, label: t('signInStatDelivered'), value: 96, decimals: 0, suffix: '%', note: t('signInStatDeliveredNote'), trend: false },
    { icon: Clock, label: t('signInStatDays'), value: 6, decimals: 0, suffix: '', note: t('signInStatDaysNote'), trend: false },
  ];
  const brand = (
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/25 bg-card font-serif text-base font-bold text-primary">{initialsOf(name)}</span>
      <div className="min-w-0">
        <p className="break-words font-serif text-xl font-bold leading-tight">{name}</p>
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{t('tagline')}</p>
      </div>
    </div>
  );
  return (
    <main className="tx-signin grid min-h-dvh lg:grid-cols-[1.35fr_1fr]">
      <section className="hidden flex-col gap-8 p-12 lg:flex">
        {brand}
        <div className="mt-auto max-w-xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-card px-3 py-1 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" />
            {t('signInBadge')}
          </p>
          <h2 className="font-serif text-5xl font-bold leading-[1.1]">
            {t('signInHeadline')} <span className="italic text-primary">{t('signInHeadlineAccent')}</span>
          </h2>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">{t('signInAbout')}</p>
        </div>
        <ul className="mb-auto grid max-w-xl grid-cols-3 gap-3">
          {stats.map(({ icon: Icon, label, value, decimals, suffix, note, trend }) => (
            <li key={label} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                <Icon className="size-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-bold leading-none"><CountUp value={value} decimals={decimals} suffix={suffix} /></p>
              <p className="mt-2 flex items-center gap-1 text-xs text-primary">
                {trend && <TrendingUp className="size-3.5 shrink-0" />}
                {note}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col items-center justify-center gap-8 p-4 sm:p-8">
        <div className="lg:hidden">{brand}</div>
        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card p-7 shadow-[0_30px_60px_-36px_rgba(40,90,75,0.45)] sm:p-10">
          <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
          <h1 className="break-words text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mb-7 mt-2 text-sm text-muted-foreground">{subtitle}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
