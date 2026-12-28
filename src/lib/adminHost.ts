/**
 * Decides whether a request is for the admin site.
 *
 * - Set ADMIN_HOSTS (comma-separated, e.g. "admin.example.com") to allow only
 *   those hostnames.
 * - When unset, any "admin.*" hostname counts (including admin.localhost).
 *
 * Safe to import from middleware (Edge runtime).
 */
export function isAdminHost(hostHeader: string | null | undefined): boolean {
  const host = (hostHeader ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host) return false;

  const configured = (process.env.ADMIN_HOSTS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return configured.length > 0 ? configured.includes(host) : host.startsWith('admin.');
}

/**
 * Whether admin routes (/admin, /super-admin, /api/admin/*) and admin sign-in
 * are permitted on this host.
 *
 * Everyone signs in on the one login page, so by default every host allows it.
 * Setting ADMIN_HOSTS restricts admins to those hosts (and admin.* stays separate).
 */
export function isAdminAllowedOnHost(hostHeader: string | null | undefined): boolean {
  if (isAdminHost(hostHeader)) return true;

  const configured = (process.env.ADMIN_HOSTS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return configured.length === 0;
}
