import prisma from '@/lib/db';

/** Stored under the body limit of the hosting platform (4.5 MB). */
export const MAX_QUESTION_FILE = 3 * 1024 * 1024;
export const QUESTION_FILE_PREFIX = 'question-';
export const QUESTION_FILE_URL = /^\/api\/question-files\/[a-z0-9]+\?t=(image|pdf|audio|video)$/;

const starts = (b: Buffer, at: number, text: string) => b.toString('latin1', at, at + text.length) === text;

/** The file type is read from the content, not trusted from the browser. */
export function detectFile(b: Buffer): { mime: string; kind: 'image' | 'pdf' | 'audio' | 'video'; ext: string } | null {
  if (starts(b, 0, '\x89PNG')) return { mime: 'image/png', kind: 'image', ext: 'png' };
  if (starts(b, 0, '\xff\xd8\xff')) return { mime: 'image/jpeg', kind: 'image', ext: 'jpg' };
  if (starts(b, 0, 'GIF8')) return { mime: 'image/gif', kind: 'image', ext: 'gif' };
  if (starts(b, 0, 'RIFF') && starts(b, 8, 'WEBP')) return { mime: 'image/webp', kind: 'image', ext: 'webp' };
  if (starts(b, 0, '%PDF-')) return { mime: 'application/pdf', kind: 'pdf', ext: 'pdf' };
  if (starts(b, 0, 'ID3') || starts(b, 0, '\xff\xfb') || starts(b, 0, '\xff\xf3')) return { mime: 'audio/mpeg', kind: 'audio', ext: 'mp3' };
  if (starts(b, 4, 'ftyp')) return { mime: 'video/mp4', kind: 'video', ext: 'mp4' };
  return null;
}

export async function saveQuestionFile(file: File): Promise<string> {
  if (file.size === 0 || file.size > MAX_QUESTION_FILE) throw new TypeError('The file must be 3 MB or smaller.');
  const buffer = Buffer.from(await file.arrayBuffer());
  const type = detectFile(buffer);
  if (!type) throw new TypeError('Attach a picture (PNG, JPG, WEBP, GIF), a PDF, an MP3 or an MP4.');
  const asset = await prisma.uploadedAsset.create({
    data: {
      filename: `${QUESTION_FILE_PREFIX}${Date.now()}.${type.ext}`,
      mimeType: type.mime,
      sizeBytes: buffer.length,
      dataBase64: buffer.toString('base64'),
    },
    select: { id: true },
  });
  return `/api/question-files/${asset.id}?t=${type.kind}`;
}
