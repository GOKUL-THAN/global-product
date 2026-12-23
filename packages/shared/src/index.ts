/** Format integer paise as Indian Rupees (e.g. 12345 -> "₹123.45"). */
export function formatInr(paise: number, decimals = 2): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(paise / 100);
}

/** Neutralize CSV formula-injection characters (=, +, -, @) on cell export. */
export function safeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
