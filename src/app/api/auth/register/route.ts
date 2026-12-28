import { NextResponse } from 'next/server';

/** Self-registration is closed: the academy's administrator creates every account. */
export async function POST() {
  return NextResponse.json({ error: 'Accounts are created by the academy. Please contact us.' }, { status: 403 });
}
