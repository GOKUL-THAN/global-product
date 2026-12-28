import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { PRIVATE_PREFIXES } from '@/lib/assignmentFiles';
import { QUESTION_FILE_PREFIX } from '@/lib/questionFiles';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const asset = await prisma.uploadedAsset.findUnique({
      where: { id },
      select: { mimeType: true, dataBase64: true, filename: true },
    });

    // Exam and assignment files are served only by routes that check who is asking.
    if (!asset || [QUESTION_FILE_PREFIX, ...PRIVATE_PREFIXES].some((prefix) => asset.filename.startsWith(prefix))) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const buffer = Buffer.from(asset.dataBase64, 'base64');
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load asset' }, { status: 500 });
  }
}
