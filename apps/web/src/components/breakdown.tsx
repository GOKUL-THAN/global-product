import { inr } from '@/components/ui';

/** Earnings and deductions of one payslip. Older payslips have no lines. */
export function Breakdown({ lines }: { lines: { code: string; name: string; kind: string; amountPaise: number }[] | null }) {
  if (!lines?.length) return <>—</>;
  return <details><summary className="cursor-pointer text-accent-text">View</summary><ul className="mt-1 text-xs">{lines.map((l) => <li key={l.code}>{l.name}: {l.kind === 'DEDUCTION' ? '−' : ''}{inr(l.amountPaise)}</li>)}</ul></details>;
}
