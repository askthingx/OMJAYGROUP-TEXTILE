import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Toaster } from 'sonner';
import { LanguageProvider } from '@/components/ui/language-provider';
import { asFontSize, asTheme, FONT_COOKIE, THEME_COOKIE } from '@/lib/cookies';
import { getLanguage } from '@/lib/language';
import './globals.css';

export const metadata: Metadata = { title: 'Om Jay Creation', description: 'Textile job-work management', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const language = await getLanguage();
  const theme = asTheme(jar.get(THEME_COOKIE)?.value);
  return (
    <html lang={language} className="app-theme" data-tx-theme={theme} data-tx-font={asFontSize(jar.get(FONT_COOKIE)?.value)} suppressHydrationWarning>
      <body className="antialiased">
        <LanguageProvider language={language}>{children}</LanguageProvider>
        <Toaster
          theme={theme}
          style={{ '--normal-bg': 'var(--popover)', '--normal-text': 'var(--popover-foreground)', '--normal-border': 'var(--border)', '--border-radius': 'var(--radius)' } as React.CSSProperties}
        />
      </body>
    </html>
  );
}
