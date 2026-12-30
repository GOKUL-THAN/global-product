import PrintButton from '@/app/student/certificates/PrintButton';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';

export async function getPerson(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true, lastName: true, role: true, phone: true, createdAt: true,
      detail: { select: { loginId: true } },
      studentProfile: { select: { academicYear: true, guardianName: true, guardianPhone: true, class: { select: { name: true } }, board: { select: { name: true } } } },
    },
  });
}

type Person = NonNullable<Awaited<ReturnType<typeof getPerson>>>;
const nameOf = (p: Person) => `${p.firstName} ${p.lastName}`;

export function IdCard({ person }: { person: Person }) {
  const student = person.studentProfile;
  const rows = [
    ['ID', person.detail?.loginId],
    ['Role', person.role === 'STUDENT' ? 'Student' : 'Staff'],
    ['Class', [student?.class?.name, student?.board?.name].filter(Boolean).join(' · ')],
    ['Year', student?.academicYear],
    ['Phone', person.phone],
    ['Emergency', [student?.guardianName, student?.guardianPhone].filter(Boolean).join(' · ')],
  ].filter(([, value]) => value);

  return (
    <article className="card max-w-sm p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-brand-700">Global Minds Academy · Identity card</p>
      <h2 className="mt-2 font-display text-xl font-bold text-gray-900">{nameOf(person)}</h2>
      <dl className="mt-2 grid grid-cols-[90px_1fr] gap-1 text-sm">
        {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-gray-500">{label}</dt><dd className="text-gray-900">{value}</dd></div>)}
      </dl>
      <div className="mt-4"><PrintButton /></div>
    </article>
  );
}

/** Printed and signed by the academy, so only an admin page shows it. */
export function Bonafide({ person }: { person: Person }) {
  const student = person.studentProfile;
  return (
    <article className="card p-8">
      <p className="text-center text-sm font-bold uppercase tracking-wider text-brand-700">Global Minds Academy, Perumbakkam, Chennai</p>
      <h2 className="mt-4 text-center font-display text-xl font-bold text-gray-900">Bonafide Certificate</h2>
      <p className="mt-6 leading-8 text-gray-800">
        This is to certify that <b>{nameOf(person)}</b>{person.detail?.loginId && ` (ID ${person.detail.loginId})`} is a student of Global Minds Academy
        {student?.class && `, studying in ${student.class.name}`}{student?.board && ` (${student.board.name})`}, and has been with us since {formatDate(person.createdAt, { month: 'long', year: 'numeric' })}.
      </p>
      <div className="mt-12 flex justify-between text-sm text-gray-600">
        <span>Date: {formatDate(new Date())}</span>
        <span>Signature and seal</span>
      </div>
      <div className="mt-4"><PrintButton /></div>
    </article>
  );
}
