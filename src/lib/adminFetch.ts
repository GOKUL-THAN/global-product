export const ADMIN_ERROR = 'admin-error';

/** `fetch` for admin saves: a rejected request is announced, so it never fails silently. */
export async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
  let message = '';
  try {
    const res = await fetch(input, init);
    if (res.ok) return res;
    const data = await res.clone().json().catch(() => ({}));
    const details = Object.entries((data?.details ?? {}) as Record<string, string[]>)
      .map(([field, errors]) => `${field}: ${errors.join(', ')}`)
      .join('; ');
    if (res.status === 401) message = 'Your session has ended. Please sign in again.';
    else if (res.status === 403) message = 'You do not have permission to do that.';
    else if (data?.error && data.error !== 'Validation failed') message = data.error;
    else message = details || 'The change could not be saved.';
    window.dispatchEvent(new CustomEvent(ADMIN_ERROR, { detail: message }));
    return res;
  } catch (error) {
    window.dispatchEvent(new CustomEvent(ADMIN_ERROR, { detail: 'Network error. Please check your connection.' }));
    throw error;
  }
}
