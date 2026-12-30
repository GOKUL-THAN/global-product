/**
 * Tax behind one interface. India GST is the first engine and calls the unchanged code in ../gst.ts; the second is a
 * configurable VAT / sales tax driven by tax codes. NEEDS ACCOUNTANT REVIEW before real use.
 */
import { BadRequestException } from '@nestjs/common';
import { computeTotals, LineIn } from '../gst';

export const REGIMES = ['IN_GST', 'VAT', 'SALES_TAX'] as const;
export type Regime = (typeof REGIMES)[number];

export interface TaxComponent { name: string; rateBps: number }
export interface TaxCode { code: string; name: string; rateBps: number; components: TaxComponent[] }
export interface TaxLine { description: string; hsn?: string; quantity: number; ratePaise: number; gstRate?: number; cessRate?: number; taxCode?: string }
export interface TaxedLine extends TaxLine {
  gstRate: number; taxablePaise: bigint; taxPaise: bigint; cessPaise: bigint;
  taxRateBps?: number; taxBreakdown?: { name: string; rateBps: number; amountPaise: number }[];
}
export interface TaxAmounts { cgst: bigint; sgst: bigint; igst: bigint; cess: bigint; other: bigint }
export interface TaxResult extends TaxAmounts { lines: TaxedLine[]; subtotal: bigint; total: bigint }
export interface Places { sellerRegion: string; buyerRegion: string }
/** systemKey null means the cost account of the document: tax that cannot be claimed back is part of the cost. */
export interface TaxPosting { systemKey: string | null; amount: bigint }

export interface TaxEngine {
  readonly regime: Regime;
  /** Rejects lines a person typed that do not fit this tax system. */
  checkEntry(lines: TaxLine[]): void;
  compute(lines: TaxLine[], places: Places): TaxResult;
  postingLines(side: 'OUT' | 'IN', t: TaxAmounts): TaxPosting[];
}

export const indiaGst: TaxEngine = {
  regime: 'IN_GST',
  checkEntry(lines) {
    if (lines.some((l) => l.gstRate === undefined || l.gstRate === null)) throw new BadRequestException('Every line needs a gstRate');
    if (lines.some((l) => l.taxCode)) throw new BadRequestException('Tax codes are for VAT and sales tax companies; use gstRate');
  },
  compute(lines, places) {
    return { ...computeTotals(lines as LineIn[], places.buyerRegion === places.sellerRegion), other: 0n };
  },
  postingLines(side, t) {
    const p = side === 'OUT' ? 'GST_OUT_' : 'GST_IN_';
    return [{ systemKey: `${p}CGST`, amount: t.cgst }, { systemKey: `${p}SGST`, amount: t.sgst }, { systemKey: `${p}IGST`, amount: t.igst }, { systemKey: side === 'OUT' ? 'CESS_OUT' : 'CESS_IN', amount: t.cess }];
  },
};

/**
 * Prices exclude tax. Each line is rounded on its own, half up, and each component of a tax code separately.
 * Inclusive prices and tax on tax are not supported. A line without a code carries no tax (drafts raised by other products).
 */
export function configurableTax(regime: 'VAT' | 'SALES_TAX', codes: Map<string, TaxCode>): TaxEngine {
  return {
    regime,
    checkEntry(lines) {
      if (lines.some((l) => l.gstRate || l.cessRate)) throw new BadRequestException('GST rates and cess are for Indian GST companies; use taxCode');
      if (lines.some((l) => !l.taxCode)) throw new BadRequestException('Every line needs a taxCode (use a zero-rate code for untaxed lines)');
    },
    compute(lines) {
      let subtotal = 0n, other = 0n;
      const out = lines.map((l): TaxedLine => {
        const code = l.taxCode ? codes.get(l.taxCode) : undefined;
        if (l.taxCode && !code) throw new BadRequestException(`Tax code ${l.taxCode} is not available on this date`);
        const taxable = (BigInt(l.ratePaise) * BigInt(Math.round(l.quantity * 1000)) + 500n) / 1000n;
        const parts = !code ? [] : (code.components.length ? code.components : [{ name: code.name, rateBps: code.rateBps }])
          .map((c) => ({ name: c.name, rateBps: c.rateBps, amount: (taxable * BigInt(c.rateBps) + 5000n) / 10000n }));
        const tax = parts.reduce((s, c) => s + c.amount, 0n);
        subtotal += taxable; other += tax;
        return { ...l, gstRate: 0, cessRate: 0, taxablePaise: taxable, taxPaise: tax, cessPaise: 0n, taxRateBps: code?.rateBps,
          taxBreakdown: code ? parts.map((c) => ({ name: c.name, rateBps: c.rateBps, amountPaise: Number(c.amount) })) : undefined };
      });
      return { lines: out, subtotal, cgst: 0n, sgst: 0n, igst: 0n, cess: 0n, other, total: subtotal + other };
    },
    postingLines(side, t) {
      return [{ systemKey: side === 'OUT' ? 'TAX_OUT' : regime === 'VAT' ? 'TAX_IN' : null, amount: t.other }];
    },
  };
}
