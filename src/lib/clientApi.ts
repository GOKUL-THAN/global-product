/** Browser-side fetch wrapper for the portals: never throws, and always yields a readable error. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

function labelled(field: string, message: string): string {
  const name = field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  if (message.toLowerCase().includes(name.split(' ').pop()!)) return message;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${message}`;
}

export async function apiRequest<T = any>(url: string, method = 'GET', body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, data: data as T };

    if (res.status === 401) return { ok: false, error: 'Your session has ended. Please sign in again.' };
    const details = data?.details
      ? Object.entries(data.details as Record<string, string[]>)
          .map(([field, messages]) => labelled(field, messages.join(', ')))
          .join('; ')
      : '';
    return { ok: false, error: details || data?.error || 'Something went wrong. Please try again.' };
  } catch {
    return { ok: false, error: 'Network error. Please check your connection.' };
  }
}
