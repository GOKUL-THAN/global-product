import { inflateRawSync } from 'zlib';

export interface ImportedQuestion {
  text: string;
  type: 'SINGLE_MCQ' | 'MULTI_MCQ' | 'NUMERICAL' | 'SHORT_ANSWER';
  options: { text: string; isCorrect: boolean }[];
  marks?: number;
  explanation?: string;
}

export interface ImportResult {
  questions: ImportedQuestion[];
  errors: string[];
}

export const MAX_QUESTIONS = 300;
const MAX_UNZIPPED = 8 * 1024 * 1024;
const LETTERS = 'ABCDEFGH';

/** Reads the named files out of a zip archive (.docx and .xlsx are zips). */
export function unzip(buffer: Buffer, wanted: (name: string) => boolean): Map<string, string> {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new TypeError('The file is damaged or is not a Word/Excel file.');

  const files = new Map<string, string>();
  let at = buffer.readUInt32LE(end + 16);
  for (let i = buffer.readUInt16LE(end + 10); i > 0; i--) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    if (wanted(name)) {
      const local = buffer.readUInt32LE(at + 42);
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      const out = method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED });
      files.set(name, out.toString('utf8'));
    }
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

const decodeXml = (value: string) =>
  value.replace(/&(#x?[0-9a-f]+|lt|gt|amp|quot|apos);/gi, (_, e: string) => {
    if (e[0] !== '#') return ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()];
    return String.fromCodePoint(parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10));
  });

/** Plain text of a .docx. Superscripts and subscripts are kept as ^ and _ so "x²" does not become "x2". */
export function docxText(buffer: Buffer): string {
  const xml = unzip(buffer, (n) => n === 'word/document.xml').get('word/document.xml');
  if (!xml) throw new TypeError('This is not a Word (.docx) file.');
  if (xml.includes('<m:oMath')) {
    throw new TypeError('This document uses Word equations, which cannot be imported. Attach those questions as pictures instead.');
  }
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((paragraph) =>
      (paragraph.match(/<w:r[ >][\s\S]*?<\/w:r>/g) ?? [])
        .map((run) => {
          const text = Array.from(run.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g))
            .map((m) => (m[2] === 'tab' ? ' ' : m[2] === 'br' ? '\n' : decodeXml(m[1] ?? '')))
            .join('');
          const align = /<w:vertAlign w:val="(superscript|subscript)"/.exec(run)?.[1];
          return align && text ? `${align === 'superscript' ? '^' : '_'}${text}` : text;
        })
        .join('')
    )
    .join('\n');
}

/** Rows of the first sheet of an .xlsx. */
export function xlsxRows(buffer: Buffer): string[][] {
  const files = unzip(buffer, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/worksheets/sheet1.xml');
  const sheet = files.get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new TypeError('This is not an Excel (.xlsx) file.');
  const textOf = (xml: string) => Array.from(xml.matchAll(/<t(?: [^>]*)?>([^<]*)<\/t>/g), (m) => decodeXml(m[1])).join('');
  const shared = (files.get('xl/sharedStrings.xml')?.match(/<si>[\s\S]*?<\/si>/g) ?? []).map(textOf);

  return (sheet.match(/<row[ >][\s\S]*?<\/row>/g) ?? []).map((row) => {
    const cells: string[] = [];
    for (const [, attrs, body = ''] of Array.from(row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))) {
      const column = /r="([A-Z]+)/.exec(attrs)?.[1] ?? 'A';
      const index = Array.from(column).reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const value = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? '';
      cells[index] = /t="s"/.test(attrs) ? shared[Number(value)] ?? '' : /t="inlineStr"/.test(attrs) ? textOf(body) : decodeXml(value);
    }
    return Array.from(cells, (c) => c ?? '');
  });
}

export function csvRows(source: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const text = source.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { rows[rows.length - 1].push(cell); cell = ''; }
    else if (ch === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

interface Draft {
  number: number;
  label: string;
  text: string;
  options: { text: string; starred: boolean }[];
  answer: string;
  marks?: string;
  explanation?: string;
}

function finish(draft: Draft, result: ImportResult) {
  const fail = (why: string) => result.errors.push(`${draft.label}: ${why}`);
  const text = draft.text.trim();
  if (!text) return fail('the question text is empty.');
  if (text.length > 5000) return fail('the question is longer than 5000 characters.');

  const marks = draft.marks ? Number(draft.marks) : undefined;
  if (marks !== undefined && !(marks > 0 && marks <= 100)) return fail('marks must be a number from 1 to 100.');
  const base = { text, marks, explanation: draft.explanation?.trim() || undefined };
  const answer = draft.answer.trim();

  if (draft.options.length === 0) {
    if (!answer) return fail('no options and no answer.');
    const type = /^-?\d+(\.\d+)?$/.test(answer) ? 'NUMERICAL' : 'SHORT_ANSWER';
    result.questions.push({ ...base, type, options: [{ text: answer, isCorrect: true }] });
    return;
  }

  if (draft.options.length < 2) return fail('give at least two options.');
  const letters: string[] = /^[A-H](\s*(,|&|and)\s*[A-H])*$/i.test(answer) ? answer.toUpperCase().match(/\b[A-H]\b/g) ?? [] : [];
  const options = draft.options.map((o, i) => ({
    text: o.text.trim(),
    isCorrect: o.starred || letters.includes(LETTERS[i]) || (!letters.length && o.text.trim().toLowerCase() === answer.toLowerCase()),
  }));
  if (options.some((o) => !o.text)) return fail('an option is empty.');
  if (letters.some((l) => LETTERS.indexOf(l) >= options.length)) return fail(`the answer "${answer}" points to a missing option.`);
  if (new Set(options.map((o) => o.text.toLowerCase())).size !== options.length) return fail('two options are the same.');
  const correct = options.filter((o) => o.isCorrect).length;
  if (!correct) return fail('no correct answer marked.');
  result.questions.push({ ...base, type: correct > 1 ? 'MULTI_MCQ' : 'SINGLE_MCQ', options });
}

/** Splits a line like "A) 4  B) 5  C) 6  D) 7" into individual option lines. */
function splitInlineOptions(line: string): string[] {
  const parts = line.split(/\s+(?=(?:\*?)\s*(?:\([A-H]\)|[A-H][.)])\s+)/i);
  return parts.length > 1 && /^(\*?)\s*(?:\(([A-H])\)|([A-H])[.)])\s*/i.test(parts[0])
    ? parts
    : [line];
}

/** Parses numbered ("1. B  2. A" or "1-B, 2-C") or ordered ("B, A, AC, 12") answer-key lines. */
function parseAnswerKeySection(lines: string[], drafts: Draft[]) {
  const numbered = new Map<number, string>();
  const ordered: string[] = [];

  for (const line of lines) {
    const matches = Array.from(
      line.matchAll(/(?:^|[\s,;])(?:Q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.):\-–]\s*\(?([A-H](?:\s*(?:,|&|and)\s*[A-H])*|-?\d+(?:\.\d+)?)\)?(?=\s|$|[,;])/gi)
    );
    if (matches.length > 0) {
      for (const m of matches) {
        numbered.set(Number(m[1]), m[2].trim());
      }
      continue;
    }
    const tokens = line
      .split(/[,;\t]+/)
      .map((t) => t.trim())
      .filter((t) => /^(?:[A-H](?:\s*(?:,|&|and)\s*[A-H])*|-?\d+(?:\.\d+)?)$/i.test(t));
    if (tokens.length > 0) ordered.push(...tokens);
  }

  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    if (d.answer.trim() || d.options.some((o) => o.starred)) continue;
    const byNum = numbered.get(d.number);
    if (byNum) d.answer = byNum;
    else if (ordered[i]) d.answer = ordered[i];
  }
}

/**
 * Typed format:
 *   1. Question        A) option   *B) correct option   Answer: B   Marks: 4   Explanation: why
 *   Also supports an "Answer Key:" / "Answers:" section at the end of the same document.
 */
export function parseText(source: string): ImportResult {
  const result: ImportResult = { questions: [], errors: [] };
  const drafts: Draft[] = [];
  const answerKeyLines: string[] = [];
  let draft: Draft | null = null;
  let inAnswerKey = false;
  const flush = () => { if (draft) drafts.push(draft); draft = null; };

  for (const raw of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const keyHeading = /^(?:answer\s*key|answers|correct\s*answers|solutions?\s*key)\s*(?:[:\-]\s*(.*))?$/i.exec(line);
    if (keyHeading && (drafts.length > 0 || draft !== null)) {
      flush();
      inAnswerKey = true;
      if (keyHeading[1]?.trim()) answerKeyLines.push(keyHeading[1].trim());
      continue;
    }
    if (inAnswerKey) {
      answerKeyLines.push(line);
      continue;
    }

    for (const part of splitInlineOptions(line)) {
      const start = /^(?:Q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.):]\s+(.*)$/i.exec(part);
      const option = /^(\*?)\s*(?:\(([A-H])\)|([A-H])[.)])\s*(.*)$/i.exec(part);
      const field = /^(answer|ans|correct(?:\s+answer)?|marks|explanation|solution)\s*[:\-]\s*(.*)$/i.exec(part);
      if (start) {
        flush();
        draft = { number: Number(start[1]), label: `Question ${start[1]}`, text: start[2], options: [], answer: '' };
      } else if (!draft) {
        continue; // Headings and instructions before the first question.
      } else if (field) {
        const key = field[1].toLowerCase();
        if (key === 'marks') draft.marks = field[2];
        else if (key === 'answer' || key === 'ans' || key.startsWith('correct')) draft.answer = field[2];
        else draft.explanation = field[2];
      } else if (option) {
        const starred = Boolean(option[1]) || /\*$/.test(option[4]);
        draft.options.push({ text: option[4].replace(/\s*\*$/, ''), starred });
      } else if (draft.explanation !== undefined) {
        draft.explanation += `\n${part}`;
      } else if (draft.options.length) {
        draft.options[draft.options.length - 1].text += ` ${part}`;
      } else {
        draft.text += `\n${part}`;
      }
    }
  }
  flush();

  if (answerKeyLines.length > 0) {
    parseAnswerKeySection(answerKeyLines, drafts);
  }
  for (const d of drafts) {
    finish(d, result);
  }
  return result;
}

/** Spreadsheet format: a header row with Question, A, B, C, D, Answer, and optionally Marks and Explanation. */
export function parseRows(rows: string[][]): ImportResult {
  const result: ImportResult = { questions: [], errors: [] };
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/^option\s+/, ''));
  const column = (name: string) => header.indexOf(name);
  if (column('question') < 0 || column('answer') < 0) {
    result.errors.push('The first row must have the headings Question, A, B, C, D, Answer.');
    return result;
  }
  const cell = (row: string[], name: string) => (column(name) < 0 ? '' : (row[column(name)] ?? '').trim());

  rows.slice(1).forEach((row, i) => {
    if (row.every((c) => !c?.trim())) return;
    finish(
      {
        number: i + 1,
        label: `Row ${i + 2}`,
        text: cell(row, 'question'),
        options: Array.from(LETTERS.toLowerCase()).map((l) => cell(row, l)).filter(Boolean).map((text) => ({ text, starred: false })),
        answer: cell(row, 'answer'),
        marks: cell(row, 'marks') || undefined,
        explanation: cell(row, 'explanation') || undefined,
      },
      result
    );
  });
  return result;
}

const xmlText = (xml: string) => decodeXml(xml.replace(/<[^>]+>/g, ''));

/** Plain text of an OpenDocument (.odt) file. */
export function odtText(buffer: Buffer): string {
  const xml = unzip(buffer, (n) => n === 'content.xml').get('content.xml');
  if (!xml) throw new TypeError('This is not an OpenDocument (.odt) file.');
  return xmlText(xml.replace(/<\/text:(p|h)>|<text:line-break\/>/g, '\n').replace(/<text:(s|tab)\b[^>]*\/>/g, ' '));
}

/** Plain text of a .pptx, slide by slide. */
export function pptxText(buffer: Buffer): string {
  const slides = unzip(buffer, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  if (!slides.size) throw new TypeError('This is not a PowerPoint (.pptx) file.');
  const number = (name: string) => Number(/(\d+)\.xml$/.exec(name)![1]);
  return Array.from(slides)
    .sort(([a], [b]) => number(a) - number(b))
    .map(([, xml]) =>
      (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? [])
        .map((p) => Array.from(p.matchAll(/<a:t>([^<]*)<\/a:t>/g), (m) => decodeXml(m[1])).join(''))
        .join('\n')
    )
    .join('\n');
}

/** Plain text of a simple .rtf document. */
export function rtfText(source: string): string {
  return source
    .replace(/\{\\(fonttbl|colortbl|stylesheet|info|\*)(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\r?\n/g, '')
    .replace(/\\(par|line)\b ?/g, '\n')
    .replace(/\\tab\b ?/g, ' ')
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+) ?\??/g, (_, code) => String.fromCharCode(Number(code) & 0xffff))
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '');
}

/** "B, A, AC, 12" → one entry per question of a paper. Null if it cannot be read. */
export function parseAnswerKey(key: string): ImportedQuestion[] | null {
  const parts = key.split(/[,;\n]+/).map((p) => p.trim().toUpperCase()).filter(Boolean);
  if (!parts.length || parts.length > MAX_QUESTIONS) return null;
  const answers: ImportedQuestion[] = [];
  for (const part of parts) {
    if (/^[A-D]{1,4}$/.test(part)) {
      const options = Array.from('ABCD', (letter) => ({ text: letter, isCorrect: part.includes(letter) }));
      answers.push({ text: '', type: options.filter((o) => o.isCorrect).length > 1 ? 'MULTI_MCQ' : 'SINGLE_MCQ', options });
    } else if (/^-?\d+(\.\d+)?$/.test(part)) {
      answers.push({ text: '', type: 'NUMERICAL', options: [{ text: part, isCorrect: true }] });
    } else return null;
  }
  return answers;
}

/** Plain text of a PDF file using pdf-parse. */
export async function pdfText(buffer: Buffer): Promise<string> {
  // Import the internal parser directly to skip pdf-parse's index.js self-test fixture read.
  const mod = await import('pdf-parse/lib/pdf-parse.js');
  const parse = (mod.default ?? mod) as (buf: Buffer) => Promise<{ text: string }>;
  const data = await parse(buffer);
  const text = (data?.text ?? '').trim();
  if (!text) {
    throw new TypeError('No readable text was found in this PDF. Please upload a text-based PDF or Word/Excel file.');
  }
  return text;
}

export async function parseQuestionFile(filename: string, buffer: Buffer): Promise<ImportResult> {
  const extension = filename.toLowerCase().split('.').pop();
  let result: ImportResult;
  if (extension === 'pdf') result = parseText(await pdfText(buffer));
  else if (extension === 'docx') result = parseText(docxText(buffer));
  else if (extension === 'xlsx') result = parseRows(xlsxRows(buffer));
  else if (extension === 'csv') result = parseRows(csvRows(buffer.toString('utf8')));
  else if (extension === 'tsv') result = parseRows(buffer.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.split('\t')));
  else if (extension === 'txt' || extension === 'md') result = parseText(buffer.toString('utf8'));
  else if (extension === 'odt') result = parseText(odtText(buffer));
  else if (extension === 'pptx') result = parseText(pptxText(buffer));
  else if (extension === 'rtf') result = parseText(rtfText(buffer.toString('latin1')));
  else throw new TypeError('Questions can be extracted from PDF (.pdf), Word (.docx), OpenDocument (.odt), PowerPoint (.pptx), Excel (.xlsx), CSV, RTF, or text files.');

  if (!result.questions.length && !result.errors.length) result.errors.push('No questions were found. Check the supported file layout.');
  if (result.questions.length > MAX_QUESTIONS) result.errors.push(`Upload at most ${MAX_QUESTIONS} questions at a time.`);
  return result;
}
