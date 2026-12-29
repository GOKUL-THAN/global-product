import { inflateRawSync, inflateSync } from 'zlib';

/** Text for content search. Office files are read exactly; PDF extraction is best effort (simple text only, no OCR). */
const LIMIT = 200_000;
const MAX_PART = 8 * 1024 * 1024; // guards against zip bombs

function officeText(b: Buffer): string {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) return '';
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  let out = '';
  for (let i = 0; i < count && i < 500 && out.length < LIMIT; i++) {
    const method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), nameLen = b.readUInt16LE(at + 28);
    const next = at + 46 + nameLen + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    const name = b.toString('utf8', at + 46, at + 46 + nameLen);
    const local = b.readUInt32LE(at + 42);
    at = next;
    if (!/^(word\/document|xl\/sharedStrings|ppt\/slides\/slide\d+)\.xml$/.test(name)) continue;
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const data = b.subarray(start, start + size);
    const xml = (method === 8 ? inflateRawSync(data, { maxOutputLength: MAX_PART }) : data).toString('utf8');
    out += xml.replace(/<\/(w:p|a:p|si)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&') + '\n';
  }
  return out;
}

function pdfText(b: Buffer): string {
  const s = b.toString('latin1');
  let out = '';
  for (const m of s.matchAll(/stream\r?\n([\s\S]*?)endstream/g)) {
    if (out.length >= LIMIT) break;
    let body = m[1];
    try { body = inflateSync(Buffer.from(body, 'latin1'), { maxOutputLength: MAX_PART }).toString('latin1'); } catch { /* not compressed */ }
    for (const t of body.matchAll(/\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")|\[((?:\\.|[^\]])*)\]\s*TJ/g)) {
      const parts = t[1] !== undefined ? [t[1]] : [...t[2].matchAll(/\(((?:\\.|[^\\()])*)\)/g)].map((x) => x[1]);
      out += parts.join('').replace(/\\([\\()])/g, '$1') + ' ';
    }
  }
  return out;
}

export function extractText(name: string, content: Buffer): string | null {
  try {
    let text: string | null = null;
    if (/\.(txt|md|csv|json|log)$/i.test(name)) text = content.subarray(0, LIMIT).toString('utf8');
    else if (/\.(docx|xlsx|pptx)$/i.test(name)) text = officeText(content);
    else if (/\.pdf$/i.test(name)) text = pdfText(content);
    return text?.replace(/\0/g, '').slice(0, LIMIT) || null;
  } catch {
    return null; // a damaged file is still stored, just not searchable
  }
}
