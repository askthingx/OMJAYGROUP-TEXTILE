import { Emblem } from '@/components/splash/emblem';

/** The centred card shared by sign in and first password. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center tx-page p-4 text-foreground">
      <div className="relative mt-8 w-full max-w-xs rounded-2xl border border-border bg-card/75 p-6 pt-12 shadow-[0_18px_40px_-24px_rgba(60,55,40,0.35)] backdrop-blur-md">
        <Emblem className="absolute -top-8 left-1/2 size-16 -translate-x-1/2" />
        <h1 className="text-center text-lg font-bold">{title}</h1>
        <p className="mb-5 text-center text-xs text-muted-foreground">{subtitle}</p>
        {children}
      </div>
    </main>
  );
}
