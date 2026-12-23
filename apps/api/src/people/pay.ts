/** Pure payslip arithmetic in integer paise. Rates and ceilings are configured by the organization; none are built in. */
export interface PayComponent { code: string; name: string; kind: string; calc: string; value: number; wageCeilingPaise: bigint | null }
export interface PayLine { code: string; name: string; kind: 'EARNING' | 'DEDUCTION'; amountPaise: number }

const half = (n: bigint, d: bigint) => (n + d / 2n) / d;
const min = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * @param earned salary for the month after loss of pay
 * @param payable / total half-days used to pro-rate fixed earnings
 */
export function applyComponents(earned: bigint, components: PayComponent[], payable: number, total: number) {
  const lines: PayLine[] = [];
  const line = (c: { code: string; name: string }, kind: PayLine['kind'], amount: bigint) => lines.push({ code: c.code, name: c.name, kind, amountPaise: Number(amount) });
  let basic = 0n, allotted = 0n, deducted = 0n;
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
  for (const c of components.filter((x) => x.kind === 'DEDUCTION').sort((a, b) => a.code.localeCompare(b.code))) {
    let amount: bigint;
    if (c.calc === 'FIXED') amount = earned > 0n ? BigInt(c.value) : 0n;
    else {
      let base = c.calc === 'PERCENT_BASIC' ? basic : earned;
      if (c.wageCeilingPaise !== null) base = min(base, c.wageCeilingPaise);
      amount = half(base * BigInt(c.value), 10000n);
    }
    amount = min(amount, earned - deducted); // net pay is never negative
    deducted += amount;
    line(c, 'DEDUCTION', amount);
  }
  return { lines, deducted };
}
