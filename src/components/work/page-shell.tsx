/** The Users and Settings screens: no app header or tabs, each has its own top bar. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-background">{children}</div>;
}
