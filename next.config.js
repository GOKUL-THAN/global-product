/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  async redirects() {
    // The production vercel.app hostname forwards public pages to the real domain. Admin and portals stay reachable.
    // The portal sign-in addresses all lead to the one sign-in system.
    const to = (source, destination) => ({ source, destination, permanent: false });
    return [
      to('/student/login', '/login?role=student'),
      to('/parent/login', '/login?role=parent'),
      to('/teacher/login', '/login?role=teacher'),
      to('/admin/login', '/admin-login'),
      to('/super-admin/login', '/admin-login'),
      to('/super-admin/dashboard', '/admin'),
      to('/admin/dashboard', '/admin'),
      {
        source: '/:path((?!admin|super-admin|api|login|register|student|teacher|parent|forgot-password|reset-password|verify-email|_next|sw\\.js|manifest\\.json|offline\\.html).*)',
        has: [{ type: 'host', value: 'gmt-academy-ten.vercel.app' }],
        destination: 'https://globalmindsacademy.space/:path',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://fonts.googleapis.com https://checkout.razorpay.com https://www.googletagmanager.com https://www.google-analytics.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: https: blob:",
              "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
              "connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
      // PDF exam attachments are shown inside the exam page; later entries win for the same header.
      {
        source: '/api/question-files/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
