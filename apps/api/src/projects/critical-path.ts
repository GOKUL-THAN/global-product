export interface PathTask { id: string; days: number; after: string[] }
export interface PathInfo { days: number; earlyStart: number; earlyFinish: number; slackDays: number; critical: boolean }

/** Critical path method over finish-to-start dependencies. Dependencies are kept acyclic where they are created. */
export function criticalPath(tasks: PathTask[]) {
  const by = new Map(tasks.map((t) => [t.id, t]));
  const order: PathTask[] = [], seen = new Set<string>();
  const visit = (t: PathTask) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    for (const p of t.after) { const x = by.get(p); if (x) visit(x); }
    order.push(t);
  };
  tasks.forEach(visit);
  const early = new Map<string, number>();
  for (const t of order) early.set(t.id, Math.max(0, ...t.after.filter((p) => by.has(p)).map((p) => early.get(p)! + by.get(p)!.days)));
  const duration = Math.max(0, ...order.map((t) => early.get(t.id)! + t.days));
  const lateFinish = new Map(order.map((t) => [t.id, duration]));
  for (const t of [...order].reverse()) for (const p of t.after) if (by.has(p)) lateFinish.set(p, Math.min(lateFinish.get(p)!, lateFinish.get(t.id)! - t.days));
  const byId = new Map<string, PathInfo>(order.map((t) => {
    const earlyStart = early.get(t.id)!, earlyFinish = earlyStart + t.days, slackDays = lateFinish.get(t.id)! - earlyFinish;
    return [t.id, { days: t.days, earlyStart, earlyFinish, slackDays, critical: slackDays === 0 }];
  }));
  return { duration, byId };
}
