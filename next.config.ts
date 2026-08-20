import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['maplibre-gl'],
  images: {
    remotePatterns: [],
  },
  async rewrites() {
    const mapUrlValue = process.env.OSIRIS_MAP_URL || 'http://127.0.0.1:8080';
    let mapUrl: URL;

    try {
      mapUrl = new URL(mapUrlValue);
    } catch {
      throw new Error('OSIRIS_MAP_URL must identify the local map server');
    }

    const allowedHosts = new Set(['map-server', '127.0.0.1', 'localhost']);
    if (
      mapUrl.protocol !== 'http:' ||
      !allowedHosts.has(mapUrl.hostname) ||
      (mapUrl.pathname !== '' && mapUrl.pathname !== '/')
    ) {
      throw new Error('OSIRIS_MAP_URL must identify the local map server');
    }

    return [
      {
        source: '/maps/:path*',
        destination: `${mapUrl.origin}/maps/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              "connect-src 'self' data: blob:",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "frame-ancestors 'self'",
            ].join('; '),
          },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
        ],
      },
    ];
  },
};

export default nextConfig;
