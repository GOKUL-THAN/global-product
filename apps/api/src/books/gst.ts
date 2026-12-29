// Integer-only GST maths in paise (BigInt) — no floating point money.
export interface LineIn { description: string; hsn?: string; quantity: number; ratePaise: number; gstRate: number; /** Compensation cess, percent of the taxable value. */ cessRate?: number }
export interface LineOut extends LineIn { taxablePaise: bigint; taxPaise: bigint; cessPaise: bigint }

export function computeTotals(lines: LineIn[], intraState: boolean) {
  let subtotal = 0n, cgst = 0n, sgst = 0n, igst = 0n, cess = 0n;
  const out: LineOut[] = lines.map((l) => {
    const qtyMilli = BigInt(Math.round(l.quantity * 1000));
    const taxable = (BigInt(l.ratePaise) * qtyMilli + 500n) / 1000n;            // round half up
    const tax = (taxable * BigInt(l.gstRate) + 50n) / 100n;
    const lineCess = (taxable * BigInt(Math.round((l.cessRate ?? 0) * 100)) + 5000n) / 10000n;
    subtotal += taxable; cess += lineCess;
    if (intraState) { const half = tax / 2n; cgst += half; sgst += tax - half; } else igst += tax;
    return { ...l, taxablePaise: taxable, taxPaise: tax, cessPaise: lineCess };
  });
  return { lines: out, subtotal, cgst, sgst, igst, cess, total: subtotal + cgst + sgst + igst + cess };
}
