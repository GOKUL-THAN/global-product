/**
 * Fails when something a person reads is not translatable or not translated.
 * Usage: node scripts/i18n-check.mjs [web|api] [path fragment ...]   (no arguments: everything)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const args = process.argv.slice(2);
const sides = args.filter((a) => a === 'web' || a === 'api');
const only = args.filter((a) => !sides.includes(a));
const wanted = (side) => !sides.length || sides.includes(side);

/** Product and format names that are written the same in every language. */
const SAME = new Set(['GMT Business Suite', 'GMT AI', 'CSV', 'PDF', 'GSTIN', 'GSTR-1', 'GSTR-3B', 'IFSC', 'PAN', 'HSN', 'SKU', 'URL', 'API', 'ID', 'IP', 'OTP', 'SMTP', 'IGST', 'CGST', 'SGST', 'TDS', 'UAN', 'ESI', 'PF', 'OFX', 'QR', 'UPI', 'INR', 'Ctrl K', 'https://']);
const hasWords = (s) => /\p{Script=Latin}{2,}/u.test(s) && !SAME.has(s.trim()) && !/^[\w.+-]+@[\w.-]+$|^https?:\/\/\S*$|^\/\S*$/.test(s.trim());
const SHOWN_ATTRS = new Set(['aria-label', 'placeholder', 'title', 'alt', 'label', 'header', 'empty', 'submitLabel', 'what']);
const SHOWN_PROPS = new Set(['label', 'header', 'title', 'empty', 'description', 'hint']);
const SHOWN_CALLS = new Set(['alert', 'confirm', 'prompt', 'toast', 'setError', 'setErr', 'setMsg', 'setMessage', 'setNote', 'setDone', 'setSaved', 'Error']);

const files = (dir) => fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f).replace(/\\/g, '/')).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.spec.ts'));
const parse = (f) => ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
const problems = [];

function catalog(dir, lang) {
  const all = {};
  for (const f of fs.readdirSync(`${dir}/${lang}`).filter((n) => n.endsWith('.json'))) {
    let json;
    try { json = JSON.parse(fs.readFileSync(`${dir}/${lang}/${f}`, 'utf8')); } catch (e) { problems.push(`${dir}/${lang}/${f}: not valid JSON (${e.message})`); continue; }
    delete json._meta;
    for (const [key, value] of Object.entries(json)) {
      for (const form of typeof value === 'string' ? [value] : Object.values(value)) {
        // A plural form may leave out the number ("one record"), but may not invent a placeholder.
        const bad = typeof value === 'string' ? placeholders(form) !== placeholders(key) : placeholders(form).split(',').some((p) => p && !placeholders(key).split(',').includes(p));
        if (bad) problems.push(`${dir}/${lang}/${f}: placeholders differ for "${key}"`);
      }
      all[key] = value;
    }
  }
  return all;
}
const LANGS = ['hi', 'ar'];
const need = (cats, key, where) => { for (const l of LANGS) if (hasWords(key) && !(key in cats[l])) problems.push(`${where}: no ${l} translation for "${key}"`); };
const at = (src, node) => `${src.fileName}:${src.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
const literal = (n) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined);

if (wanted('web')) {
  const cats = Object.fromEntries(LANGS.map((l) => [l, catalog('apps/web/src/messages', l)]));
  for (const f of files('apps/web/src').filter((f) => !f.includes('/messages/') && !/lib\/(i18n|format)\.ts$/.test(f) && (!only.length || only.some((o) => f.includes(o))))) {
    const src = parse(f);
    const raw = (node, text, what) => { if (hasWords(text)) problems.push(`${at(src, node)}: ${what} not wrapped in t(): ${JSON.stringify(text.trim().slice(0, 70))}`); };
    /** Every string that can end up on screen from this expression: direct, either side of ?: or ||, or a template. */
    const shown = (e, what) => {
      if (!e) return;
      if (literal(e) !== undefined) raw(e, literal(e), what);
      else if (ts.isTemplateExpression(e)) { raw(e, [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(' '), what); e.templateSpans.forEach((s) => shown(s.expression, what)); }
      else if (ts.isConditionalExpression(e)) { shown(e.whenTrue, what); shown(e.whenFalse, what); }
      else if (ts.isBinaryExpression(e)) { const op = e.operatorToken.kind; if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.PlusToken) { shown(e.left, what); shown(e.right, what); } else if (op === ts.SyntaxKind.AmpersandAmpersandToken) shown(e.right, what); }
      else if (ts.isParenthesizedExpression(e)) shown(e.expression, what);
    };
    const visit = (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 't') { const k = literal(n.arguments[0]); if (k !== undefined) need(cats, k, at(src, n)); }
      else if (ts.isJsxText(n)) raw(n, n.text.replace(/&\w+;/g, ' '), 'text');
      else if (ts.isJsxExpression(n) && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) shown(n.expression, 'text');
      else if (ts.isJsxAttribute(n) && SHOWN_ATTRS.has(n.name.getText())) shown(n.initializer && ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer, n.name.getText());
      else if (ts.isPropertyAssignment(n) && SHOWN_PROPS.has(n.name.getText())) shown(n.initializer, n.name.getText());
      else if ((ts.isCallExpression(n) || ts.isNewExpression(n)) && ts.isIdentifier(n.expression) && SHOWN_CALLS.has(n.expression.text)) shown(n.arguments?.[0], `${n.expression.text}()`);
      else if (ts.isPropertyAccessExpression(n) && /^toLocale(Date|Time)?String$/.test(n.name.text)) problems.push(`${at(src, n)}: use lib/format instead of ${n.name.text}()`);
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
}

if (wanted('api')) {
  const cats = Object.fromEntries(LANGS.map((l) => [l, catalog('apps/api/src/i18n', l)]));
  for (const f of files('apps/api/src').filter((f) => !f.includes('/i18n/') && (!only.length || only.some((o) => f.includes(o))))) {
    const src = parse(f);
    /** A template becomes a key with {placeholders}; either side of ?: counts. */
    const messages = (e, node) => {
      if (!e) return;
      if (literal(e) !== undefined) need(cats, literal(e), at(src, node));
      else if (ts.isTemplateExpression(e)) {
        const used = new Set();
        const name = (x) => { let n = (ts.isPropertyAccessExpression(x) ? x.name.text : ts.isIdentifier(x) ? x.text : 'value'); while (used.has(n)) n += '_'; used.add(n); return n; };
        const key = e.head.text + e.templateSpans.map((s) => `{${name(s.expression)}}${s.literal.text}`).join('');
        // Placeholder names are free; the shape of the sentence is what has to be catalogued.
        const shape = (s) => s.replace(/\{\w+\}/g, '{}');
        for (const l of LANGS) if (hasWords(key.replace(/\{\w+\}/g, '')) && !Object.keys(cats[l]).some((k) => shape(k) === shape(key))) problems.push(`${at(src, node)}: no ${l} translation for "${key}"`);
      } else if (ts.isConditionalExpression(e)) { messages(e.whenTrue, node); messages(e.whenFalse, node); }
      else if (ts.isObjectLiteralExpression(e)) for (const p of e.properties) { if (ts.isPropertyAssignment(p) && p.name.getText() === 'message') messages(p.initializer, node); }
    };
    const visit = (n) => {
      if (ts.isNewExpression(n) && /(Exception)$/.test(n.expression.getText())) messages(n.arguments?.[0], n);
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
}

console.log(problems.join('\n') || 'Translations complete.');
if (problems.length) { console.log(`${problems.length} problem(s).`); process.exit(1); }
