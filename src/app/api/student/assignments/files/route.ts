import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { saveUpload } from '@/lib/files';
import { MAX_UPLOAD } from '@/lib/fileTypes';
import { fileUrlFor, submissionPrefix } from '@/lib/assignmentFiles';

export const dynamic = 'force-dynamic';

/** Stores a student's work and returns the address to submit with the assignment. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(['STUDENT']);
    if (Number(request.headers.get('content-length')) > MAX_UPLOAD + 100_000) {
      return NextResponse.json({ error: 'The file must be 3 MB or smaller.' }, { status: 413 });
    }
    const file = (await request.formData().catch(() => null))?.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file.' }, { status: 400 });
    const recent = await prisma.uploadedAsset.count({
      where: { filename: { startsWith: `${submissionPrefix(user.id)}~` }, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
    });
    if (recent >= 20) return NextResponse.json({ error: 'Too many uploads. Try again in an hour.' }, { status: 429 });
    const saved = await saveUpload(file, submissionPrefix(user.id));
    return NextResponse.json({ url: fileUrlFor(saved.id), name: saved.name }, { status: 201 });
  } catch (error) {
    if (error instanceof TypeError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'Failed to upload the file');
  }
}
