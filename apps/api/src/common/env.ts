export interface Env {
  accessSecret: string; refreshSecret: string; accessTtl: number; refreshTtlDays: number;
  webOrigin: string; isProd: boolean; throttleLimit: number; cookiePath: string;
}
export function loadEnv(): Env {
  const e = process.env;
  const accessSecret = e.JWT_ACCESS_SECRET ?? '';
  const refreshSecret = e.JWT_REFRESH_SECRET ?? '';
  if (accessSecret.length < 32 || refreshSecret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set (>=32 chars). See .env.example');
  }
  return {
    accessSecret, refreshSecret,
    accessTtl: Number(e.ACCESS_TTL_SECONDS ?? 900),
    refreshTtlDays: Number(e.REFRESH_TTL_DAYS ?? 7),
    webOrigin: e.WEB_ORIGIN ?? 'http://localhost:3000',
    isProd: e.NODE_ENV === 'production',
    throttleLimit: Number(e.THROTTLE_LIMIT ?? 100),
    cookiePath: e.COOKIE_PATH ?? '/auth', // '/api/auth' when the web app proxies the API under /api
  };
}
