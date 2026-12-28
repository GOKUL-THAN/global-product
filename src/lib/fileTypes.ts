/**
 * Any file may be uploaded. Only the types below are shown inside the browser; everything else is
 * downloaded, so an uploaded web page or script can never run as part of this site.
 */

/** Stored under the body limit of the hosting platform (4.5 MB). */
export const MAX_UPLOAD = 3 * 1024 * 1024;

export type InlineKind = 'image' | 'pdf' | 'audio' | 'video';

const starts = (b: Buffer, at: number, text: string) => b.toString('latin1', at, at + text.length) === text;

/** The type of a file the browser can safely show, read from its content rather than its name. */
export function detectFile(b: Buffer): { mime: string; kind: InlineKind; ext: string } | null {
  if (starts(b, 0, '\x89PNG')) return { mime: 'image/png', kind: 'image', ext: 'png' };
  if (starts(b, 0, '\xff\xd8\xff')) return { mime: 'image/jpeg', kind: 'image', ext: 'jpg' };
  if (starts(b, 0, 'GIF8')) return { mime: 'image/gif', kind: 'image', ext: 'gif' };
  if (starts(b, 0, 'RIFF') && starts(b, 8, 'WEBP')) return { mime: 'image/webp', kind: 'image', ext: 'webp' };
  if (starts(b, 0, '%PDF-')) return { mime: 'application/pdf', kind: 'pdf', ext: 'pdf' };
  if (starts(b, 0, 'ID3') || starts(b, 0, '\xff\xfb') || starts(b, 0, '\xff\xf3')) return { mime: 'audio/mpeg', kind: 'audio', ext: 'mp3' };
  if (starts(b, 4, 'ftyp')) return { mime: 'video/mp4', kind: 'video', ext: 'mp4' };
  return null;
}

/** A file name that is safe in a database prefix and a download header. Letters of any language are kept. */
export function safeName(name: string): string {
  return name.replace(/[\x00-\x1f\x7f"\\/~<>:|?*]+/g, '_').trim().slice(-120) || 'file';
}
