/**
 * The service clock stops while a ticket waits on the customer (status PENDING) and the
 * deadlines move out by the time waited. A deadline already missed stays missed.
 */
interface Clock { pausedAt: Date | null; pausedSeconds: number; firstRespondedAt: Date | null; firstResponseDueAt: Date | null; resolutionDueAt: Date | null }

export function resumeClock(t: Clock, now = new Date()) {
  if (!t.pausedAt) return {};
  const waited = now.getTime() - t.pausedAt.getTime();
  const moved = (due: Date | null) => (due && due > t.pausedAt! ? new Date(due.getTime() + waited) : due);
  return {
    pausedAt: null,
    pausedSeconds: t.pausedSeconds + Math.round(waited / 1000),
    resolutionDueAt: moved(t.resolutionDueAt),
    ...(t.firstRespondedAt ? {} : { firstResponseDueAt: moved(t.firstResponseDueAt) }),
  };
}

/** Database filter for tickets that have missed a deadline. `fields` is prisma.deskTicket.fields. */
export function breachedWhere(fields: { pausedAt: any }, now = new Date()) {
  return [
    { pausedAt: null, resolutionDueAt: { lt: now } },
    { resolutionDueAt: { lt: fields.pausedAt } },
    { pausedAt: null, firstRespondedAt: null, firstResponseDueAt: { lt: now } },
    { firstRespondedAt: null, firstResponseDueAt: { lt: fields.pausedAt } },
  ];
}
