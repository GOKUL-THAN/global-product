/** Pure payslip arithmetic in integer paise. Rates and ceilings are configured by the organization; none are applied unless it adds them. */
export interface Slab { uptoPaise: number | null; amountPaise: number }
export interface PayComponent { code: string; name: string; kind: string; calc: string; value: number; wageCeilingPaise: bigint | null; eligibilityMaxPaise?: bigint | null; slabs?: unknown }
export interface PayLine { code: string; name: string; kind: 'EARNING' | 'DEDUCTION' | 'EMPLOYER'; amountPaise: number }

const half = (n: bigint, d: bigint) => (n + d / 2n) / d;
const min = (a: bigint, b: bigint) => (a < b ? a : b);

/** The first band whose upper limit covers the wage; a band with no limit covers everything above. */
export function slabAmount(slabs: Slab[], wage: bigint) {
  const sorted = [...slabs].sort((a, b) => (a.uptoPaise ?? Number.MAX_SAFE_INTEGER) - (b.uptoPaise ?? Number.MAX_SAFE_INTEGER));
  return BigInt(sorted.find((s) => s.uptoPaise === null || wage <= BigInt(s.uptoPaise))?.amountPaise ?? 0);
}

/**
 * @param earned salary for the month after loss of pay
 * @param payable / total half-days used to pro-rate fixed earnings
 */
export function applyComponents(earned: bigint, components: PayComponent[], payable: number, total: number) {
  const lines: PayLine[] = [];
  const line = (c: { code: string; name: string }, kind: PayLine['kind'], amount: bigint) => lines.push({ code: c.code, name: c.name, kind, amountPaise: Number(amount) });
  let basic = 0n, allotted = 0n, deducted = 0n, employer = 0n;
  const earnings = components.filter((c) => c.kind === 'EARNING').sort((a, b) => Number(b.code === 'BASIC') - Number(a.code === 'BASIC') || a.code.localeCompare(b.code));
  for (const c of earnings) {
    let amount = c.calc === 'FIXED' ? half(BigInt(c.value) * BigInt(payable), BigInt(total || 1))
      : half((c.calc === 'PERCENT_BASIC' ? basic : earned) * BigInt(c.value), 10000n);
    amount = min(amount, earned - allotted); // earnings can never add up to more than the salary
    if (c.code === 'BASIC') basic = amount;
    allotted += amount;
    line(c, 'EARNING', amount);
  }
  if (earned > allotted) line({ code: 'OTHER', name: earnings.length ? 'Other allowances' : 'Salary' }, 'EARNING', earned - allotted);
  const charge = (c: PayComponent) => {
    if (c.eligibilityMaxPaise != null && earned > c.eligibilityMaxPaise) return 0n;
    if (c.calc === 'SLAB') return earned > 0n ? slabAmount((c.slabs as Slab[]) ?? [], earned) : 0n;
    if (c.calc === 'FIXED') return earned > 0n ? BigInt(c.value) : 0n;
    let base = c.calc === 'PERCENT_BASIC' ? basic : earned;
    if (c.wageCeilingPaise !== null) base = min(base, c.wageCeilingPaise);
    return half(base * BigInt(c.value), 10000n);
  };
  const byCode = (kind: string) => components.filter((x) => x.kind === kind).sort((a, b) => a.code.localeCompare(b.code));
  for (const c of byCode('DEDUCTION')) {
    const amount = min(charge(c), earned - deducted); // net pay is never negative
    deducted += amount;
    line(c, 'DEDUCTION', amount);
  }
  // Paid by the employer on top of the salary; it never reduces take-home pay.
  for (const c of byCode('EMPLOYER')) { const amount = charge(c); employer += amount; line(c, 'EMPLOYER', amount); }
  return { lines, deducted, employer };
}
