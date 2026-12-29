import type { StudentPulse } from './pulseData';

/** Totals for a group of students: a class, or the whole academy. */
export function classSummary(students: StudentPulse[]) {
  const scores = students.map((s) => s.pulse.score).filter((s): s is number => s !== null);
  const bySubject = new Map<string, number[]>();
  for (const student of students) {
    for (const m of student.pulse.mastery) bySubject.set(m.subject, [...(bySubject.get(m.subject) ?? []), m.value]);
  }
  const mean = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const count = (level: string) => students.filter((s) => s.pulse.level === level).length;

  return {
    average: scores.length ? mean(scores) : null,
    onTrack: count('on-track'),
    watch: count('watch'),
    atRisk: count('at-risk'),
    noData: count('new'),
    subjects: Array.from(bySubject, ([subject, values]) => ({ subject, value: mean(values), students: values.length })).sort((a, b) => a.value - b.value),
  };
}
