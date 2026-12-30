/** OFX and SWIFT MT940 bank statements, reduced to the same rows the CSV import uses. */
export interface StatementRow { date: string; description: string; reference?: string; amountPaise: number }

/** "-1234.5" or "1234,50" to signed paise without floating point. */
export function toPaise(raw: string) {
  const m = /^([+-])?(\d*)(?:[.,](\d{0,}))?$/.exec(raw.trim());
  if (!m || (!m[2] && !m[3])) return null;
  const frac = `${m[3] ?? ''}00`.slice(0, 2);
  const v = Number(m[2] || '0') * 100 + Number(frac);
  return m[1] === '-' ? -v : v;
}
const cut = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

export function parseOfx(text: string): StatementRow[] {
  const rows: StatementRow[] = [];
  for (const block of text.split(/<STMTTRN>/i).slice(1)) {
    const body = block.split(/<\/STMTTRN>/i)[0];
    const tag = (name: string) => new RegExp(`<${name}>([^<\\r\\n]*)`, 'i').exec(body)?.[1]?.trim();
    const d = /^(\d{4})(\d{2})(\d{2})/.exec(tag('DTPOSTED') ?? '');
    const amountPaise = toPaise(tag('TRNAMT') ?? '');
    if (!d || amountPaise === null || amountPaise === 0) continue;
    const description = cut([tag('NAME'), tag('MEMO')].filter(Boolean).join(' ') || tag('TRNTYPE') || 'Bank transaction', 200);
    const reference = cut(tag('CHECKNUM') ?? tag('FITID') ?? '', 80);
    rows.push({ date: `${d[1]}-${d[2]}-${d[3]}`, description, amountPaise, ...(reference ? { reference } : {}) });
  }
  return rows;
}

export function parseMt940(text: string): StatementRow[] {
  const rows: StatementRow[] = [];
  const fields = text.replace(/\r/g, '').split(/\n(?=:\d{2}[A-Z]?:)/);
  for (let i = 0; i < fields.length; i++) {
    const m = /^:61:(\d{2})(\d{2})(\d{2})(?:\d{4})?(R?[CD])[A-Z]?(\d+,\d*)(?:[NSF][A-Z0-9]{3})?([^\n/]*)/.exec(fields[i]);
    if (!m) continue;
    const value = toPaise(m[5]);
    if (!value) continue;
    // RC reverses a credit (money out); RD reverses a debit (money in).
    const out = m[4] === 'D' || m[4] === 'RC';
    const info = fields[i + 1]?.startsWith(':86:') ? fields[i + 1].slice(4) : '';
    const reference = cut(m[6] === 'NONREF' ? '' : m[6], 80);
    rows.push({ date: `20${m[1]}-${m[2]}-${m[3]}`, description: cut(info, 200) || 'Bank transaction', amountPaise: out ? -value : value, ...(reference ? { reference } : {}) });
  }
  return rows;
}

export const parseStatement = (format: 'ofx' | 'mt940', content: string) => (format === 'ofx' ? parseOfx(content) : parseMt940(content));
