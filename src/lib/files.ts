import { NextResponse } from 'next/server';
import type { UploadedAsset } from '@prisma/client';
import prisma from '@/lib/db';
import { detectFile, MAX_UPLOAD, safeName, type InlineKind } from '@/lib/fileTypes';

/** Stored names are "<prefix>~<original name>"; the prefix says who may open the file. */
export async function saveUpload(file: File, prefix: string): Promise<{ id: string; kind: InlineKind | 'file'; name: string }> {
  if (file.size === 0) throw new TypeError('That file is empty.');
  if (file.size > MAX_UPLOAD) throw new TypeError('The file must be 3 MB or smaller.');
  const buffer = Buffer.from(await file.arrayBuffer());
  const type = detectFile(buffer);
  const name = safeName(file.name);
  const asset = await prisma.uploadedAsset.create({
    data: {
      filename: `${prefix}~${name}`,
      mimeType: type?.mime ?? 'application/octet-stream',
      sizeBytes: buffer.length,
      dataBase64: buffer.toString('base64'),
    },
    select: { id: true },
  });
  return { id: asset.id, kind: type?.kind ?? 'file', name };
}

/** Sends a stored file: known media to be viewed, anything else as a download. */
export function fileResponse(asset: Pick<UploadedAsset, 'filename' | 'mimeType' | 'dataBase64'>): NextResponse {
  const inline = asset.mimeType !== 'application/octet-stream';
  const name = asset.filename.slice(asset.filename.indexOf('~') + 1);
  return new NextResponse(Buffer.from(asset.dataBase64, 'base64'), {
    headers: {
      'Content-Type': asset.mimeType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
