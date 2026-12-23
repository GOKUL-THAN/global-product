/** A tiny arithmetic language for computed fields: numbers, field keys, + - * / and brackets. Nothing is ever eval'd. */
type Node = { n: number } | { f: string } | { op: string; a: Node; b: Node } | { neg: Node };

export function parseFormula(source: string): { tree: Node; fields: string[] } {
  if (source.length > 200) throw new Error('Formula is too long');
  const tokens = source.match(/\s+|\d+(\.\d+)?|[a-z][a-z0-9_]*|[-+*/()]|./g)?.filter((t) => t.trim()) ?? [];
  let i = 0, depth = 0;
  const fields = new Set<string>();
  const expr = (): Node => { let a = term(); while (tokens[i] === '+' || tokens[i] === '-') a = { op: tokens[i++], a, b: term() }; return a; };
  const term = (): Node => { let a = factor(); while (tokens[i] === '*' || tokens[i] === '/') a = { op: tokens[i++], a, b: factor() }; return a; };
  const factor = (): Node => {
    const t = tokens[i++];
    if (++depth > 30) throw new Error('Formula is too deeply nested');
    let node: Node;
    if (t === '-') node = { neg: factor() };
    else if (t === '(') { node = expr(); if (tokens[i++] !== ')') throw new Error('Missing )'); }
    else if (t !== undefined && /^\d/.test(t)) node = { n: Number(t) };
    else if (t !== undefined && /^[a-z]/.test(t)) { fields.add(t); node = { f: t }; }
    else throw new Error(t === undefined ? 'Formula is incomplete' : `Unexpected "${t}"`);
    depth--;
    return node;
  };
  const tree = expr();
  if (i < tokens.length) throw new Error(`Unexpected "${tokens[i]}"`);
  return { tree, fields: [...fields] };
}

/** Returns null when an input is blank or the result is not a finite number (such as division by zero). */
export function evaluate(tree: Node, values: Record<string, unknown>): number | null {
  const run = (x: Node): number => {
    if ('n' in x) return x.n;
    if ('f' in x) { const v = values[x.f]; return typeof v === 'number' ? v : NaN; }
    if ('neg' in x) return -run(x.neg);
    const a = run(x.a), b = run(x.b);
    return x.op === '+' ? a + b : x.op === '-' ? a - b : x.op === '*' ? a * b : a / b;
  };
  const r = run(tree);
  return Number.isFinite(r) ? Math.round(r * 1e6) / 1e6 : null;
}
