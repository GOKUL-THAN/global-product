/**
 * Learning Pulse: one reading of how a student is doing, worked out from records the academy already
 * holds. Pure functions only, so the student, parent, teacher and admin screens always agree.
 * It is arithmetic on real records, not an AI model, and it returns null instead of guessing.
 */

export interface PulseInput {
  attendance: { date: Date; status: string }[];
  attempts: { at: Date; percentage: number | null; subject: string }[];
  submissions: { at: Date; marks: number | null; totalMarks: number | null }[];
  /** Assignments already past their due date that applied to this student. */
  assignmentsDue: number;
  assignmentsOverdue: number;
  courseProgress: number[];
  openDoubts: number;
}

export type PulseLevel = 'on-track' | 'watch' | 'at-risk' | 'new';
export type FactorKey = 'attendance' | 'tests' | 'assignments' | 'courses';

export interface PulseFactor { key: FactorKey; label: string; value: number | null; weight: number }
export interface PulseSignal { tone: 'good' | 'warn' | 'bad'; text: string }

export interface Pulse {
  score: number | null;
  level: PulseLevel;
  factors: PulseFactor[];
  attendanceRate: number | null;
  testAverage: number | null;
  testsTaken: number;
  assignmentsOverdue: number;
  openDoubts: number;
  xp: number;
  playerLevel: number;
  levelProgress: number;
  streak: number;
  history: number[];
  forecast: { next: number; trend: 'up' | 'down' | 'flat' } | null;
  mastery: { subject: string; value: number; count: number }[];
  signals: PulseSignal[];
}

export const LEVEL_LABEL: Record<PulseLevel, string> = {
  'on-track': 'On track', watch: 'Needs watching', 'at-risk': 'Needs help', new: 'Not enough records yet',
};

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const clamp = (n: number) => Math.min(100, Math.max(0, n));
const round = (n: number | null) => (n === null ? null : Math.round(clamp(n)));

/** Weighted mean of the factors that have data; a missing factor neither helps nor hurts. */
export function blendScore(factors: { value: number | null; weight: number }[]): number | null {
  const known = factors.filter((f): f is { value: number; weight: number } => f.value !== null);
  const weight = known.reduce((s, f) => s + f.weight, 0);
  return weight ? Math.round(known.reduce((s, f) => s + f.value * f.weight, 0) / weight) : null;
}

export function levelFor(score: number | null): PulseLevel {
  if (score === null) return 'new';
  if (score >= 70) return 'on-track';
  return score >= 50 ? 'watch' : 'at-risk';
}

/** Straight-line trend through the latest test scores (oldest first). Needs three of them. */
export function forecastNext(history: number[]): Pulse['forecast'] {
  const points = history.slice(-6);
  const n = points.length;
  if (n < 3) return null;
  const meanX = (n - 1) / 2;
  const meanY = points.reduce((a, b) => a + b, 0) / n;
  const slope = points.reduce((s, y, x) => s + (x - meanX) * (y - meanY), 0) / points.reduce((s, _, x) => s + (x - meanX) ** 2, 0);
  return { next: Math.round(clamp(meanY + slope * (n - meanX))), trend: slope > 2 ? 'up' : slope < -2 ? 'down' : 'flat' };
}

const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Consecutive days with activity, ending today or yesterday. */
export function streakDays(dates: Date[], now = new Date()): number {
  const days = new Set(dates.map(dayKey));
  const DAY = 24 * 60 * 60 * 1000;
  let cursor = now.getTime();
  if (!days.has(dayKey(now))) cursor -= DAY;
  let streak = 0;
  while (days.has(dayKey(new Date(cursor)))) { streak += 1; cursor -= DAY; }
  return streak;
}

export function computePulse(input: PulseInput, now = new Date()): Pulse {
  const counted = input.attendance.filter((a) => a.status !== 'EXCUSED');
  const attended = counted.filter((a) => a.status === 'PRESENT' || a.status === 'LATE');
  const attendanceRate = counted.length ? round((attended.length / counted.length) * 100) : null;

  const scored = input.attempts
    .filter((a): a is PulseInput['attempts'][number] & { percentage: number } => a.percentage !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const history = scored.map((a) => Math.round(clamp(a.percentage)));
  const testAverage = round(average(history.slice(-10)));

  const onTime = input.assignmentsDue ? ((input.assignmentsDue - input.assignmentsOverdue) / input.assignmentsDue) * 100 : null;
  const marked = input.submissions.filter((s) => s.marks !== null && s.totalMarks);
  const markAverage = average(marked.map((s) => ((s.marks as number) / (s.totalMarks as number)) * 100));
  const assignmentValue = round(average([onTime, markAverage].filter((v): v is number => v !== null)));

  const factors: PulseFactor[] = [
    { key: 'tests', label: 'Test scores', value: testAverage, weight: 35 },
    { key: 'attendance', label: 'Attendance', value: attendanceRate, weight: 30 },
    { key: 'assignments', label: 'Assignments', value: assignmentValue, weight: 20 },
    { key: 'courses', label: 'Course progress', value: round(average(input.courseProgress)), weight: 15 },
  ];
  // Course progress alone (a fresh enrolment at 0%) says nothing about how someone is doing.
  const hasEvidence = factors.some((f) => f.key !== 'courses' && f.value !== null);
  const score = hasEvidence ? blendScore(factors) : null;

  const subjects = new Map<string, number[]>();
  for (const a of scored) subjects.set(a.subject, [...(subjects.get(a.subject) ?? []), clamp(a.percentage)]);
  const mastery = Array.from(subjects, ([subject, values]) => ({ subject, value: Math.round(average(values) as number), count: values.length }))
    .sort((a, b) => b.value - a.value);

  const xp = input.attempts.length * 50 + input.submissions.length * 30 + attended.length * 10;
  const playerLevel = Math.floor(Math.sqrt(xp / 100)) + 1;
  const floor = (playerLevel - 1) ** 2 * 100;
  const levelProgress = Math.round(((xp - floor) / (playerLevel ** 2 * 100 - floor)) * 100);

  const forecast = forecastNext(history);
  const signals: PulseSignal[] = [];
  if (attendanceRate !== null && attendanceRate < 75) signals.push({ tone: 'bad', text: `Attendance is ${attendanceRate}%, below the 75% mark.` });
  if (input.assignmentsOverdue > 0) signals.push({ tone: 'bad', text: `${input.assignmentsOverdue} assignment${input.assignmentsOverdue > 1 ? 's are' : ' is'} past due and not submitted.` });
  if (forecast?.trend === 'down') signals.push({ tone: 'warn', text: 'Test scores have been sliding over recent attempts.' });
  if (forecast?.trend === 'up') signals.push({ tone: 'good', text: 'Test scores are rising over recent attempts.' });
  const weakest = mastery[mastery.length - 1];
  if (weakest && weakest.value < 60) signals.push({ tone: 'warn', text: `${weakest.subject} is the weakest subject, averaging ${weakest.value}%.` });
  if (mastery[0] && mastery[0].value >= 75) signals.push({ tone: 'good', text: `${mastery[0].subject} is a strength, averaging ${mastery[0].value}%.` });
  if (input.openDoubts > 0) signals.push({ tone: 'warn', text: `${input.openDoubts} doubt${input.openDoubts > 1 ? 's are' : ' is'} still open.` });

  const activity = [...attended.map((a) => a.date), ...input.attempts.map((a) => a.at), ...input.submissions.map((s) => s.at)];

  return {
    score, level: levelFor(score), factors, attendanceRate, testAverage, testsTaken: history.length,
    assignmentsOverdue: input.assignmentsOverdue, openDoubts: input.openDoubts,
    xp, playerLevel, levelProgress, streak: streakDays(activity, now), history: history.slice(-12),
    forecast, mastery, signals,
  };
}
