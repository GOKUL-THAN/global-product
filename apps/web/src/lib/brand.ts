/** Replaces the accent colour the Tailwind indigo classes use. */
export function applyBrand(color: string | null | undefined) {
  const s = document.documentElement.style;
  const set = (name: string, value: string | null) => (value ? s.setProperty(name, value) : s.removeProperty(name));
  const ok = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
  set('--color-indigo-600', ok);
  set('--color-indigo-700', ok && `color-mix(in srgb, ${ok} 82%, black)`);
}
