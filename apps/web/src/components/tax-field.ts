'use client';
import { api } from '@/lib/api';
import { useList, type Field } from '@/components/ui';

/** The tax choice of a one-line document form: a GST rate, or a tax code for a VAT or sales tax company. */
export function useTaxField() {
  const { data } = useList<any>(() => Promise.all([api('/books/entity'), api('/books/tax-codes?pageSize=100')]), []);
  const gst = (data?.[0]?.taxRegime ?? 'IN_GST') === 'IN_GST';
  const codes = new Map<string, any>((data?.[1]?.items ?? []).map((c: any) => [c.code, c]));
  const field: Field = gst
    ? { name: 'gstRate', label: 'GST %', type: 'select', required: true, options: ['0', '5', '12', '18', '28'].map((x) => ({ value: x, label: `${x}%` })) }
    : { name: 'taxCode', label: 'Tax code', type: 'select', required: true, options: [...codes.values()].map((c) => ({ value: c.code, label: `${c.code} ${c.name}` })) };
  const line = (v: Record<string, string>) => (gst ? { gstRate: Number(v.gstRate) } : { taxCode: v.taxCode });
  return { gst, field, line };
}
