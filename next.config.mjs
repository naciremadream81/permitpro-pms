/**
 * Security headers applied to every response.
 *
 * A full Content-Security-Policy is intentionally not set yet: Next.js inline
 * scripts and the optional Cloudflare analytics beacon need a nonce-based
 * policy, which should be added and tested on its own. `frame-ancestors`
 * is safe today because the app never embeds itself.
 */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // Loaded at runtime from node_modules (traced into the standalone build).
  serverExternalPackages: ['@google-cloud/storage'],
  poweredByHeader: false,
  experimental: {
    // proxy.ts makes Next.js buffer each request body, by default only up to
    // 10 MB; larger uploads reached the route cut off and failed. 31 MB fits
    // a 30 MB file (MAX_UPLOAD_BYTES in lib/api-security.ts) plus multipart
    // overhead, and stays under Cloud Run's 32 MiB request cap.
    proxyClientMaxBodySize: '31mb',
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
