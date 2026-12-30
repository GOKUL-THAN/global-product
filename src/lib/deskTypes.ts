export interface DiaryEntry { id: string; teacherId: string; teacherName: string; group: string; groupName: string; date: string; topic: string; homework: string; createdAt: string }
export interface MeetingSlot { id: string; teacherId: string; teacherName: string; date: string; start: string; minutes: number; mode: string }
export interface MeetingBooking { slotId: string; parentId: string; parentName: string; childName: string; note: string; createdAt: string }
export interface Survey { id: string; title: string; description: string; audience: 'STUDENT' | 'PARENT' | 'TEACHER'; options: string[]; closesOn: string; createdAt: string }
export interface SurveyAnswer { surveyId: string; userId: string; userName: string; option: string; at: string }
export interface Ticket { id: string; userId: string; userName: string; role: string; category: string; subject: string; status: 'OPEN' | 'ANSWERED' | 'CLOSED'; messages: { name: string; staff: boolean; body: string; at: string }[]; createdAt: string }
export interface StaffDay { userId: string; name: string; date: string; in: string; out: string | null }
export interface Expense { id: string; date: string; category: string; amountPaise: number; note: string; by: string }

export const TICKET_CATEGORIES = ['Academics', 'Fees', 'Technical problem', 'Complaint', 'Suggestion', 'Other'];
export const EXPENSE_CATEGORIES = ['Rent', 'Salaries', 'Utilities', 'Materials', 'Marketing', 'Maintenance', 'Other'];

/** Back-to-back meeting times starting at "HH:MM"; none may run past midnight. */
export function slotTimes(start: string, minutes: number, count: number): string[] {
  const [h, m] = start.split(':').map(Number);
  return Array.from({ length: count }, (_, i) => h * 60 + m + i * minutes)
    .filter((t) => t + minutes <= 24 * 60)
    .map((t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
}

/** Money in and out for each month (YYYY-MM), newest first. */
export function monthlyTotals(income: { month: string; paise: number }[], expenses: { month: string; paise: number }[]) {
  const months = new Map<string, { income: number; expense: number }>();
  const row = (month: string) => {
    if (!months.has(month)) months.set(month, { income: 0, expense: 0 });
    return months.get(month)!;
  };
  income.forEach((i) => { row(i.month).income += i.paise; });
  expenses.forEach((e) => { row(e.month).expense += e.paise; });
  return Array.from(months, ([month, v]) => ({ month, ...v, net: v.income - v.expense })).sort((a, b) => b.month.localeCompare(a.month));
}

export type ChapterMarks = Record<string, 'LEARNED' | 'REVISED'>;
export interface Deck { id: string; title: string; group: string; groupName: string; ownerId: string; ownerName: string; cards: { front: string; back: string }[]; createdAt: string }
export interface Post { id: string; group: string; groupName: string; authorId: string; authorName: string; staff: boolean; title: string; body: string; replies: { authorName: string; staff: boolean; body: string; at: string }[]; createdAt: string }
export interface Remark { id: string; studentId: string; studentName: string; kind: 'PRAISE' | 'CONCERN' | 'NOTE'; text: string; byId: string; byName: string; at: string }
export interface Item { id: string; name: string; kind: string; total: number }
export interface Loan { id: string; itemId: string; itemName: string; userId: string; userName: string; issued: string; due: string; returned: string | null }
export interface Payslip { id: string; userId: string; name: string; month: string; basicPaise: number; allowancePaise: number; deductionPaise: number; netPaise: number; note: string; paidOn: string }

export const ITEM_KINDS = ['Book', 'Study material', 'Equipment', 'Uniform', 'Other'];

/** One "front | back" card per line; lines without both sides are dropped. */
export function parseCards(text: string): { front: string; back: string }[] {
  return text.split('\n').map((line) => {
    const at = line.indexOf('|');
    return at < 0 ? { front: '', back: '' } : { front: line.slice(0, at).trim(), back: line.slice(at + 1).trim() };
  }).filter((c) => c.front && c.back);
}

/** Place of `mine` among everyone's best scores; equal scores share a place. */
export function standing(mine: number, best: number[]) {
  const total = best.length;
  return {
    rank: 1 + best.filter((s) => s > mine).length,
    total,
    percentile: total > 1 ? Math.round((best.filter((s) => s < mine).length / (total - 1)) * 100) : null,
    average: total ? Math.round(best.reduce((a, b) => a + b, 0) / total) : 0,
    top: total ? Math.round(Math.max(...best)) : 0,
  };
}
