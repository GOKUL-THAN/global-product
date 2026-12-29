import { createHash } from 'crypto';
import { computeTotals, LineIn } from '../gst';

/** Golden values written against the GST code as it stood before the tax engine. They must never change. */
const line = (ratePaise: number, gstRate: number, quantity = 1, cessRate?: number): LineIn => ({ description: 'x', ratePaise, gstRate, quantity, cessRate });
const nums = (lines: LineIn[], intra: boolean) => {
  const t = computeTotals(lines, intra);
  return [t.subtotal, t.cgst, t.sgst, t.igst, t.cess, t.total].map(Number);
};

describe('GST golden values', () => {
  // [lines, [subtotal, cgst, sgst, igst, cess, total]]
  it('splits odd tax per line, giving the extra paisa to SGST', () => {
    // 18% of 1005 = 180.9 -> 181 (90 + 91), three times over; a header split would give 271 / 272
    expect(nums([line(1005, 18), line(1005, 18), line(1005, 18)], true)).toEqual([3015, 270, 273, 0, 0, 3558]);
    expect(nums([line(1005, 18), line(1005, 18), line(1005, 18)], false)).toEqual([3015, 0, 0, 543, 0, 3558]);
    expect(nums([line(5, 18)], true)).toEqual([5, 0, 1, 0, 0, 6]);
  });
  it('rounds half up at the .5 boundary of value, tax and cess', () => {
    expect(nums([line(1, 0, 0.5)], true)).toEqual([1, 0, 0, 0, 0, 1]);
    expect(nums([line(1, 0, 0.499)], true)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(nums([line(10, 5)], false)).toEqual([10, 0, 0, 1, 0, 11]);
    expect(nums([line(9, 5)], false)).toEqual([9, 0, 0, 0, 0, 9]);
    expect(nums([line(5000, 0, 1, 0.01)], true)).toEqual([5000, 0, 0, 0, 1, 5001]);
    expect(nums([line(4999, 0, 1, 0.01)], true)).toEqual([4999, 0, 0, 0, 0, 4999]);
  });
  it('handles fractional quantities and every rate', () => {
    expect(nums([line(33333, 18, 2.555)], true)).toEqual([85166, 7665, 7665, 0, 0, 100496]);
    expect(nums([0, 5, 12, 18, 28].map((r) => line(99999, r)), false)).toEqual([499995, 0, 0, 63000, 0, 562995]);
  });
  it('adds compensation cess on the taxable value', () => {
    expect(nums([line(123457, 28, 3, 12), line(777, 28, 1, 1.5)], true)).toEqual([371148, 51961, 51961, 0, 44457, 519527]);
  });
  it('stays exact near 1e12 paise', () => {
    expect(nums([line(999_999_999_999, 28, 1, 400)], false)).toEqual([999999999999, 0, 0, 280000000000, 3999999999996, 5279999999995]);
    expect(nums([line(999_999_999_999, 18, 1_000_000)], true).map(String)).toEqual(['999999999999000000', '89999999999910000', '89999999999910000', '0', '0', '1179999999998820000']);
  });
  it('gives the same answer for a seeded corpus of 4000 documents', () => {
    let seed = 20261229;
    const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 4294967296) * n); };
    const hash = createHash('sha256');
    for (let i = 0; i < 4000; i++) {
      const lines = Array.from({ length: 1 + rnd(6) }, () => line(rnd(i % 7 ? 1_000_000 : 1_000_000_000), [0, 5, 12, 18, 28][rnd(5)], (1 + rnd(i % 3 ? 20_000 : 1000)) / 1000, rnd(4) ? undefined : rnd(40_001) / 100));
      const t = computeTotals(lines, rnd(2) === 0);
      hash.update(JSON.stringify([t.subtotal, t.cgst, t.sgst, t.igst, t.cess, t.total, t.lines.map((l) => [l.taxablePaise, l.taxPaise, l.cessPaise])], (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    }
    expect(hash.digest('hex')).toBe('1f50088bb52d98de5a437df12e42cac3141aa453520d01d11a5a133a8775d469');
  });
});
