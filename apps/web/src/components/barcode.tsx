/** Code 39 barcode, readable by ordinary scanners. Each character has five bars (two of them wide) and one wide space. */
const BARS = ['10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010', '00110'];
const GROUPS = [['1234567890', 1], ['ABCDEFGHIJ', 2], ['KLMNOPQRST', 3], ['UVWXYZ-. *', 0]] as const;

function pattern(ch: string): number[] | null {
  for (const [set, wideSpace] of GROUPS) {
    const i = set.indexOf(ch);
    if (i < 0) continue;
    const out: number[] = [];
    for (let k = 0; k < 5; k++) { out.push(BARS[i][k] === '1' ? 3 : 1); if (k < 4) out.push(k === wideSpace ? 3 : 1); }
    return out;
  }
  return null;
}

export function Barcode({ value }: { value: string }) {
  const chars = `*${value.toUpperCase()}*`.split('').map(pattern);
  if (value.includes('*') || chars.some((c) => !c)) return <p className="text-xs text-faint">This code has characters a Code 39 barcode cannot carry.</p>;
  let x = 10; const bars: { x: number; w: number }[] = [];
  for (const c of chars) { c!.forEach((w, i) => { if (i % 2 === 0) bars.push({ x, w }); x += w; }); x += 1; }
  return (
    <figure className="inline-block max-w-full bg-white p-2 text-center text-black">
      <svg width={(x + 10) * 1.5} height={60} viewBox={`0 0 ${x + 10} 40`} preserveAspectRatio="none" className="max-w-full" role="img" aria-label={`Barcode ${value}`}>{bars.map((b) => <rect key={b.x} x={b.x} y={0} width={b.w} height={40} fill="black" />)}</svg>
      <figcaption className="font-mono text-xs">{value}</figcaption>
    </figure>
  );
}
