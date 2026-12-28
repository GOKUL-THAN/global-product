import { NextResponse } from 'next/server';

/** Map the auth helpers' thrown errors to HTTP responses; anything else is a 500. */
export function apiError(error: unknown, fallback = 'Request failed'): NextResponse {
  if (error instanceof Error && (error.message === 'UNAUTHORIZED' || error.message === 'FORBIDDEN')) {
    return NextResponse.json({ error: error.message }, { status: error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }
  console.error(fallback, error instanceof Error ? error.message : error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

// The database cannot store the NUL character, so it is removed from anything a visitor sends.
const stripNul = (value: string) => value.replace(/\u0000/g, '');

export async function readJson(request: Request): Promise<unknown | null> {
  try {
    return JSON.parse(await request.text(), (_key, value) => (typeof value === 'string' ? stripNul(value) : value));
  } catch {
    return null;
  }
}

/** A request body as an object. Anything else becomes `{}`, which validation then rejects with a 400. */
export async function readBody(request: Request): Promise<any> {
  const value = await readJson(request);
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function queryParam(params: URLSearchParams, name: string): string | undefined {
  return stripNul(params.get(name) ?? '') || undefined;
}

export function intParam(params: URLSearchParams, name: string, fallback: number, min: number, max: number): number {
  const value = Number.parseInt(params.get(name) ?? '', 10);
  return Number.isNaN(value) ? fallback : Math.min(max, Math.max(min, value));
}
