// With API_PROXY_TARGET set, the API is served from the web app's own address under /api (set NEXT_PUBLIC_API_URL=/api),
// so the sign-in cookie stays same-site even though the two are deployed separately.
const api = process.env.API_PROXY_TARGET;

export default {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async rewrites() { return api ? [{ source: '/api/:path*', destination: `${api.replace(/\/$/, '')}/:path*` }] : []; },
};
