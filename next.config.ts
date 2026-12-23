import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

// A forwarded port (VS Code, Cursor) keeps the public host name but says the request came from localhost.
const dev = process.env.NODE_ENV === 'development';

const config: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ['**.devtunnels.ms'],
  experimental: { serverActions: { allowedOrigins: dev ? ['localhost:3000'] : [] } },
  turbopack: { root: __dirname },
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
};

export default config;
