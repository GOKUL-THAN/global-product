import { randomInt } from 'crypto';

const PREFIX: Record<string, string> = { STUDENT: 'STU', PARENT: 'PAR', TEACHER: 'TEA', ACADEMIC_ADMIN: 'ADM' };
// No 0/O or 1/I, so an ID can be read out and typed without mistakes.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function newLoginId(role: string): string {
  return `${PREFIX[role] ?? 'USR'}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
}
