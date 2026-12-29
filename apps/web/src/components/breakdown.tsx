import { Badge, inr } from '@/components/ui';

const TONES: Record<string, 'success' | 'warn' | 'danger'> = {
  ACTIVE: 'success', APPROVED: 'success', FINALIZED: 'success', REIMBURSED: 'success', HIRED: 'success', DONE: 'success', COMPLETED: 'success', PRESENT: 'success', PAID: 'success',
  PENDING: 'warn', SUBMITTED: 'warn', DRAFT: 'warn', ON_HOLD: 'warn', WAITING: 'warn', HALF_DAY: 'warn',
  REJECTED: 'danger', CANCELLED: 'danger', ABSENT: 'danger',
};
/** A record's status as a coloured pill; the words stay as given. */
export function StatusBadge({ status, label = status }: { status: string; label?: string }) {
  return <Badge tone={TONES[status.toUpperCase()]}>{label}</Badge>;
}

/** Earnings and deductions of one payslip. Older payslips have no lines. */
export function Breakdown({ lines }: { lines: { code: string; name: string; kind: string; amountPaise: number }[] | null }) {
  if (!lines?.length) return <>—</>;
  return <details><summary className="cursor-pointer text-accent-text">View</summary><ul className="mt-1 whitespace-nowrap text-xs">{lines.map((l) => <li key={l.code}>{l.name}: {l.kind === 'DEDUCTION' ? '−' : ''}{inr(l.amountPaise)}</li>)}</ul></details>;
}
