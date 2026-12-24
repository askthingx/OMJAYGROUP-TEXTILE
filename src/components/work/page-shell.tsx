import { PAGE_COLUMN } from './ui-bits';

/** The Users, Settings and My account screens: no app header or tabs, each has its own back button. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="tx-page flex min-h-screen flex-col overflow-x-clip bg-background">
      <main className={`${PAGE_COLUMN} !mx-auto w-full !max-w-6xl !pt-6 !pb-8 sm:!px-6`}>
        <div className="flex flex-col gap-5">{children}</div>
      </main>
    </div>
  );
}
