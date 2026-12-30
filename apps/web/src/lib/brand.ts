/** Replaces the accent colour; the other accent shades are derived from it in globals.css. */
export function applyBrand(color: string | null | undefined) {
  const s = document.documentElement.style;
  const set = (name: string, value: string | null) => (value ? s.setProperty(name, value) : s.removeProperty(name));
  const ok = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
  set('--brand', ok);
}
