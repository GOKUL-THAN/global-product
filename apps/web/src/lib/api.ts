const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
import { getLocale } from './i18n';
export class ApiError extends Error { constructor(public status: number, message: string, public body?: any) { super(message); } }

// Only the short-lived access token is visible to script. The refresh token is an httpOnly cookie set by the API.
const store = {
  get access() { return typeof window === 'undefined' ? null : sessionStorage.getItem('gm_access'); },
  set(t: { accessToken: string }) { sessionStorage.setItem('gm_access', t.accessToken); localStorage.removeItem('gm_refresh'); },
  clear() { sessionStorage.removeItem('gm_access'); sessionStorage.removeItem('gm_search'); localStorage.removeItem('gm_refresh'); },
};
export const session = store;

async function raw(path: string, init: RequestInit & { auth?: boolean } = {}) {
  // For FormData the browser must set the multipart Content-Type (with its boundary) itself.
  const headers: Record<string, string> = { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(init.headers as any) };
  headers['Accept-Language'] ??= getLocale();
  if (init.auth !== false && store.access) headers.Authorization = `Bearer ${store.access}`;
  const res = await fetch(BASE + path, { ...init, headers, credentials: path.startsWith('/auth/') ? 'include' : 'same-origin' });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, Array.isArray(body?.message) ? body.message.join('; ') : body?.message ?? res.statusText, body);
  return body;
}

let refreshing: Promise<void> | null = null;
/** One refresh at a time, across tabs too: presenting an already rotated cookie revokes the whole session. */
function refresh() {
  return (refreshing ??= (async () => {
    const before = store.access;
    const run = async () => {
      // A token left in localStorage by an earlier version is exchanged once, then removed.
      const legacy = localStorage.getItem('gm_refresh');
      store.set(await raw('/auth/refresh', { method: 'POST', body: JSON.stringify(legacy ? { refreshToken: legacy } : {}), auth: false }));
    };
    try { if (navigator.locks) await navigator.locks.request('gm-refresh', run); else await run(); }
    catch (e) { if (store.access === before) store.clear(); throw e; }
  })().finally(() => { refreshing = null; }));
}

export async function api<T = any>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  try { return await raw(path, init); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || init.auth === false) throw e;
    try { await refresh(); } catch { throw e; }
    return raw(path, init);
  }
}
export const upload = <T = any>(p: string, body: FormData) => api<T>(p, { method: 'POST', body });
export const post = <T = any>(p: string, body?: unknown, auth = true) => api<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}), auth });
