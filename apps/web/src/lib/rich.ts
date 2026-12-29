/**
 * The only formatting mail supports: **bold**, *italic*, "- " lists and bare links. Everything is escaped first,
 * so a message body can never carry markup of its own.
 */
export function richHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (s: string) => esc(s)
    .replace(/https?:\/\/[^\s<>]+[^\s<>.,;:!?)]/g, (u) => `<a href="${u}">${u}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  return text.split(/\r?\n/).map((l) => (/^- /.test(l) ? `&bull; ${inline(l.slice(2))}` : inline(l))).join('<br>');
}
