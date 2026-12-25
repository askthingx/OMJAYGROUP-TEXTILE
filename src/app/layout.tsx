import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Toaster } from 'sonner';
import { LanguageProvider } from '@/components/ui/language-provider';
import { asFontSize, asTheme, FONT_COOKIE, THEME_COOKIE } from '@/lib/cookies';
import { getLanguage } from '@/lib/language';
import { companyName } from '@/services/settings.service';
import './globals.css';

/** The tab carries the business's current name. */
export async function generateMetadata(): Promise<Metadata> {
  const name = await companyName();
  return { title: name, description: 'Textile business management', robots: { index: false, follow: false }, manifest: '/manifest.webmanifest', appleWebApp: { capable: true, title: name } };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const language = await getLanguage();
  const theme = asTheme(jar.get(THEME_COOKIE)?.value);
  return (
    <html lang={language} className="app-theme" data-tx-theme={theme} data-tx-font={asFontSize(jar.get(FONT_COOKIE)?.value)} suppressHydrationWarning>
      <head>
        {/* Chrome announces "installable" once, often before React is ready: park it for the Install app button. */}
        <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e;window.dispatchEvent(new Event('app:installable'))});window.addEventListener('appinstalled',function(){window.__installPrompt=null});" }} />
      </head>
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
