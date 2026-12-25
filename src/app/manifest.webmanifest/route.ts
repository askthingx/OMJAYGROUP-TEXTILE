import { companyName } from '@/services/settings.service';

export const dynamic = 'force-dynamic';

/** What the browser installs: the business's current name and the app's icon. */
export async function GET() {
  const name = await companyName();
  return Response.json({
    name,
    short_name: name,
    description: 'Textile business management',
    id: '/',
    start_url: '/',
    scope: '/',
    background_color: '#ffffff',
    theme_color: '#000000',
    display: 'standalone',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json' } });
}
