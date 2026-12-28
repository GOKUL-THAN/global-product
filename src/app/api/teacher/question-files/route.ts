import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import { MAX_QUESTION_FILE, saveQuestionFile } from '@/lib/questionFiles';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    await requireAuth(['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    if (Number(request.headers.get('content-length')) > MAX_QUESTION_FILE + 100_000) {
      return NextResponse.json({ error: 'The file must be 3 MB or smaller.' }, { status: 413 });
    }
    const file = (await request.formData().catch(() => null))?.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file.' }, { status: 400 });
    return NextResponse.json({ url: await saveQuestionFile(file) }, { status: 201 });
  } catch (error) {
    if (error instanceof TypeError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'Failed to upload the file');
  }
}
