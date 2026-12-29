import { LEVEL_LABEL, type Pulse } from './pulse';

/** A plain-language summary, shown to families and read aloud by the voice briefing. */
export function briefing(name: string, pulse: Pulse): string {
  if (pulse.score === null) return `${name} does not have enough records for a pulse score yet. It appears after attendance, a test or an assignment is recorded.`;
  return [
    `${name} has a pulse score of ${pulse.score} out of 100. ${LEVEL_LABEL[pulse.level]}.`,
    pulse.attendanceRate !== null ? `Attendance is ${pulse.attendanceRate} percent.` : '',
    pulse.testAverage !== null ? `Recent tests average ${pulse.testAverage} percent.` : '',
    ...pulse.signals.filter((s) => !s.text.startsWith('Attendance')).map((s) => s.text),
  ].filter(Boolean).join(' ');
}

/** The next things a student can do, most urgent first. */
export function missions(pulse: Pulse): { title: string; detail: string; href: string }[] {
  const list: { title: string; detail: string; href: string }[] = [];
  if (pulse.assignmentsOverdue) list.push({ title: 'Clear overdue assignments', detail: `${pulse.assignmentsOverdue} waiting`, href: '/student/assignments' });
  const weakest = pulse.mastery[pulse.mastery.length - 1];
  if (weakest && weakest.value < 75) list.push({ title: `Practise ${weakest.subject}`, detail: `Averaging ${weakest.value}%. A short drill moves it most.`, href: '/student/practice' });
  if (!pulse.testsTaken) list.push({ title: 'Take the diagnostic test', detail: 'It shows where to start.', href: '/student/diagnostic' });
  if (pulse.openDoubts) list.push({ title: 'Follow up your open doubts', detail: `${pulse.openDoubts} not yet resolved`, href: '/student/doubts' });
  if (pulse.attendanceRate !== null && pulse.attendanceRate < 75) list.push({ title: 'Attend the next class', detail: `Attendance is ${pulse.attendanceRate}%`, href: '/student/attendance' });
  list.push({ title: 'Plan the week', detail: 'Block out three focus sprints.', href: '/student/planner' });
  return list.slice(0, 4);
}

/** Something a parent can say or do tonight. */
export function parentTips(name: string, pulse: Pulse): string[] {
  const tips: string[] = [];
  const weakest = pulse.mastery[pulse.mastery.length - 1];
  if (pulse.assignmentsOverdue) tips.push(`Ask ${name} which assignment is pending, and agree on a day to finish it.`);
  if (pulse.attendanceRate !== null && pulse.attendanceRate < 75) tips.push('Ask what is making classes hard to attend.');
  if (weakest && weakest.value < 60) tips.push(`Ask ${name} to teach you one idea from ${weakest.subject}. Explaining it shows what is unclear.`);
  if (pulse.forecast?.trend === 'up') tips.push(`Tell ${name} you noticed the test scores going up.`);
  if (!tips.length) tips.push(`Ask ${name} what they learnt this week that they enjoyed.`);
  return tips;
}

/** What a teacher can do next for a student. */
export function intervention(pulse: Pulse): string {
  if (pulse.level === 'new') return 'Mark attendance or set a first test to get a reading.';
  if (pulse.assignmentsOverdue) return 'Follow up on overdue assignments.';
  if (pulse.attendanceRate !== null && pulse.attendanceRate < 75) return 'Contact the family about attendance.';
  const weakest = pulse.mastery[pulse.mastery.length - 1];
  if (weakest && weakest.value < 60) return `Set targeted practice in ${weakest.subject}.`;
  if (pulse.forecast?.trend === 'down') return 'Arrange a short one-to-one check-in.';
  return pulse.level === 'on-track' ? 'Offer a stretch task.' : 'Keep watching this week.';
}
