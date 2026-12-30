import prisma from './db';
import { formatDate, formatDateTime } from './dates';
import { getSchedule, type ScheduleScope } from './schedule';
import { listLeave } from './leave';
import { getRecord, listRecords } from './store';
import type { ChapterMarks, Deck, Loan, MeetingBooking, MeetingSlot, Post, Remark, StaffDay, SurveyAnswer, Survey, Ticket } from './deskTypes';

/**
 * Everything a student, teacher or parent can see about themselves in their portal, laid out as
 * plain tables for the admin. Each table holds the latest ROW_LIMIT rows.
 */
export const ROW_LIMIT = 200;

export type Cell = string | { text: string; href: string };
export interface RecordSection { id: string; title: string; columns: string[]; rows: Cell[][] }

const day = (d: Date | null | undefined) => (d ? formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const at = (d: Date | null | undefined) => (d ? formatDateTime(d) : '—');
const text = (value: string | number | null | undefined, max = 160) => {
  if (value === null || value === undefined || value === '') return '—';
  const s = String(value);
  return s.length > max ? `${s.slice(0, max)}…` : s;
};
const percent = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${Math.round(n)}%`);
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;
const person = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const link = (label: string, href: string): Cell => ({ text: label, href });
const fileCell = (url: string | null): Cell => (url ? link('Open file', url) : '—');
const section = (id: string, title: string, columns: string[], rows: Cell[][]): RecordSection => ({ id, title, columns, rows });

const names = { select: { firstName: true, lastName: true } } as const;
const take = ROW_LIMIT;

async function leaveSection(studentUserIds: string[]): Promise<RecordSection> {
  const requests = await listLeave(studentUserIds);
  return section('leave', 'Leave requests', ['Student', 'From', 'To', 'Reason', 'Status', 'Asked by', 'Decided by'],
    requests.map((q) => [q.studentName, q.from, q.to, text(q.reason), q.status, q.requestedByName, text(q.reviewedByName)]));
}

async function scheduleSection(scope: ScheduleScope): Promise<RecordSection> {
  const events = await getSchedule(scope);
  return section('schedule', 'Next two weeks', ['Date', 'Time', 'Type', 'What', 'Detail'],
    events.map((e) => [e.day, e.time || 'All day', e.kind, e.title, text(e.detail)]));
}

/** Records every signed-in person has: account details, devices, activity, messages and notifications. */
async function accountSections(userId: string): Promise<RecordSection[]> {
  const [posts, decks, loans, remarks, marks] = await Promise.all([
    listRecords<Post>('post'), listRecords<Deck>('deck'), listRecords<Loan>('loan'),
    listRecords<Remark>('remark'), getRecord<ChapterMarks>('syllabus', userId),
  ]);
  const chapters = marks ? await prisma.chapter.findMany({ where: { id: { in: Object.keys(marks) } }, select: { id: true, name: true, subject: { select: { name: true } } } }) : [];
  const about = remarks.filter((r) => r.studentId === userId || r.byId === userId);
  const added = <T,>(rows: T[], make: () => RecordSection) => (rows.length ? [make()] : []);
  const [tickets, surveys, answers, slots, bookings, staffDays] = await Promise.all([
    listRecords<Ticket>('ticket'), listRecords<Survey>('survey'), listRecords<SurveyAnswer>('answer'),
    listRecords<MeetingSlot>('ptm-slot'), listRecords<MeetingBooking>('ptm-booking'), listRecords<StaffDay>('staff', `${userId}.`),
  ]);
  const surveyTitle = new Map(surveys.map((s) => [s.id, s.title]));
  const slotById = new Map(slots.map((s) => [s.id, s]));
  const meetings = bookings.filter((b) => b.parentId === userId || slotById.get(b.slotId)?.teacherId === userId);
  const [account, preferences, sessions, logs, messages, notifications] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true, createdAt: true, emailVerified: true, preferredLang: true, detail: true } }),
    prisma.notificationPreference.findMany({ where: { userId } }),
    prisma.session.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, take, select: { ipAddress: true, userAgent: true, createdAt: true, lastSeenAt: true } }),
    prisma.auditLog.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take, select: { createdAt: true, action: true, entity: true, status: true, ipAddress: true } }),
    prisma.directMessage.findMany({ where: { OR: [{ senderId: userId }, { receiverId: userId }] }, include: { sender: names, receiver: names }, orderBy: { createdAt: 'desc' }, take }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take }),
  ]);
  return [
    ...added(chapters, () => section('syllabus', 'Syllabus progress', ['Subject', 'Chapter', 'Status'], chapters.map((c) => [c.subject.name, c.name, marks![c.id]]))),
    ...added(about, () => section('remarks', 'Teacher remarks', ['Date', 'Student', 'By', 'Type', 'Remark'], about.map((r) => [at(new Date(r.at)), r.studentName, r.byName, r.kind, text(r.text, 300)]))),
    ...added(posts.filter((p) => p.authorId === userId), () => section('forum', 'Forum posts', ['Date', 'Class', 'Title', 'Replies'], posts.filter((p) => p.authorId === userId).map((p) => [at(new Date(p.createdAt)), p.groupName, text(p.title), String(p.replies.length)]))),
    ...added(decks.filter((d) => d.ownerId === userId), () => section('decks', 'Flashcard decks', ['Created', 'Title', 'Class', 'Cards'], decks.filter((d) => d.ownerId === userId).map((d) => [at(new Date(d.createdAt)), text(d.title), d.groupName, String(d.cards.length)]))),
    ...added(loans.filter((l) => l.userId === userId), () => section('loans', 'Books and items', ['Item', 'Issued', 'Due', 'Returned'], loans.filter((l) => l.userId === userId).map((l) => [l.itemName, l.issued, l.due, l.returned ?? '—']))),
    section('helpdesk', 'Help desk requests', ['Raised', 'Category', 'Subject', 'Status', 'Last message'],
      tickets.filter((t) => t.userId === userId).map((t) => [at(new Date(t.createdAt)), t.category, text(t.subject), t.status, text(t.messages[t.messages.length - 1]?.body, 300)])),
    section('surveys', 'Survey and consent answers', ['Answered', 'Form', 'Answer'],
      answers.filter((a) => a.userId === userId).map((a) => [at(new Date(a.at)), text(surveyTitle.get(a.surveyId)), a.option])),
    section('meetings', 'Parent-teacher meetings', ['Date', 'Time', 'Teacher', 'Parent', 'Child', 'Note'],
      meetings.map((b) => { const s = slotById.get(b.slotId); return [s?.date ?? '—', s?.start ?? '—', s?.teacherName ?? '—', b.parentName, b.childName, text(b.note)]; })),
    ...(staffDays.length ? [section('staff', 'Staff attendance', ['Date', 'In', 'Out'], staffDays.sort((a, b) => b.date.localeCompare(a.date)).slice(0, take).map((d) => [d.date, d.in, d.out ?? '—']))] : []),
    section('account', 'Account', ['Field', 'Value'], [
      ['Login ID', text(account.detail?.loginId)], ['Role', account.role], ['Section', text(account.detail?.section)], ['Department', text(account.detail?.department)],
      ['Employee ID', text(account.detail?.employeeId)], ['Relationship', text(account.detail?.relationship)],
      ['Joined', day(account.createdAt)], ['Email verified', account.emailVerified ? 'Yes' : 'No'], ['Language', account.preferredLang],
      ['Notifications switched off', text(preferences.filter((p) => !p.enabled).map((p) => `${p.channel} ${p.category}`).join(', '))],
    ]),
    section('devices', 'Signed-in devices', ['Device', 'IP address', 'Signed in', 'Last seen'],
      sessions.map((s) => [text(s.userAgent, 90), text(s.ipAddress), at(s.createdAt), at(s.lastSeenAt)])),
    section('activity', 'Portal activity', ['When', 'Action', 'On', 'Result', 'IP address'],
      logs.map((l) => [at(l.createdAt), l.action, l.entity, l.status, text(l.ipAddress)])),
    section('messages', 'Messages', ['Sent', 'From', 'To', 'Subject', 'Message', 'Read'],
      messages.map((m) => [at(m.createdAt), person(m.sender), person(m.receiver), text(m.subject), text(m.body, 400), m.isRead ? 'Yes' : 'No'])),
    section('notifications', 'Notifications', ['Date', 'Title', 'Message', 'Read'],
      notifications.map((n) => [at(n.createdAt), text(n.title), text(n.message, 300), n.isRead ? 'Yes' : 'No'])),
  ];
}

export async function studentSections(userId: string, profileId: string, showMoney: boolean): Promise<RecordSection[]> {
  const profile = await prisma.studentProfile.findUniqueOrThrow({
    where: { id: profileId },
    include: {
      board: { select: { shortName: true } }, class: { select: { name: true } },
      parentLinks: { include: { parent: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } } } } } },
      batchStudents: { include: { batch: { select: { name: true, scheduleText: true, teacher: { select: { user: names } } } } } },
    },
  });

  const [enrolments, lessons, attendance, submissions, attempts, doubts, plans, diagnostics, errors, bookmarks, certificates, activities] = await Promise.all([
    prisma.enrolment.findMany({ where: { userId }, include: { course: { select: { title: true } } }, orderBy: { enrolledAt: 'desc' }, take }),
    prisma.lessonProgress.findMany({ where: { userId }, include: { lesson: { select: { title: true, module: { select: { course: { select: { title: true } } } } } } }, orderBy: { lastAccess: 'desc' }, take }),
    prisma.attendanceRecord.findMany({ where: { studentId: profileId }, include: { batch: { select: { name: true } }, markedBy: names }, orderBy: { date: 'desc' }, take }),
    prisma.assignmentSubmission.findMany({ where: { userId }, include: { assignment: { select: { title: true, totalMarks: true } } }, orderBy: { submittedAt: 'desc' }, take }),
    prisma.testAttempt.findMany({ where: { userId }, include: { test: { select: { title: true } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.doubt.findMany({ where: { userId }, include: { replies: { include: { user: names }, orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.studyPlan.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take }),
    prisma.diagnosticReport.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take }),
    prisma.errorNotebookEntry.findMany({ where: { userId }, include: { question: { select: { text: true } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.bookmark.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take }),
    prisma.certificate.findMany({ where: { userId }, orderBy: { issuedAt: 'desc' }, take }),
    prisma.activityRegistration.findMany({ where: { userId }, include: { activity: { select: { title: true } } }, orderBy: { createdAt: 'desc' }, take }),
  ]);

  const sections = [
    section('profile', 'Student profile', ['Field', 'Value'], [
      ['Class', text(profile.class?.name)], ['Board', text(profile.board?.shortName)], ['Stream', text(profile.stream)],
      ['School', text(profile.school)], ['City', text(profile.city)], ['State', text(profile.state)],
      ['Date of birth', day(profile.dateOfBirth)], ['Guardian', text(profile.guardianName)], ['Guardian phone', text(profile.guardianPhone)],
    ]),
    section('parents', 'Linked parents', ['Parent', 'Email', 'Phone', 'Link'],
      profile.parentLinks.map((l) => [link(person(l.parent.user), `/users/${l.parent.user.id}/record`), l.parent.user.email, text(l.parent.user.phone), l.verified ? 'Approved' : 'Waiting for approval'])),
    section('batches', 'Batches', ['Batch', 'Schedule', 'Teacher', 'Status'],
      profile.batchStudents.map((b) => [b.batch.name, text(b.batch.scheduleText), b.batch.teacher ? person(b.batch.teacher.user) : '—', b.status])),
    section('courses', 'Courses', ['Course', 'Progress', 'Status', 'Enrolled'],
      enrolments.map((e) => [e.course.title, percent(e.progress), e.status, day(e.enrolledAt)])),
    section('lessons', 'Lesson progress', ['Course', 'Lesson', 'Progress', 'Last opened'],
      lessons.map((l) => [l.lesson.module.course.title, l.lesson.title, l.completed ? 'Completed' : percent(l.progress), at(l.lastAccess)])),
    section('attendance', 'Attendance', ['Date', 'Session', 'Batch', 'Mode', 'Status', 'Marked by'],
      attendance.map((a) => [day(a.date), text(a.sessionName), text(a.batch?.name), a.mode, a.status, person(a.markedBy)])),
    section('assignments', 'Assignments', ['Assignment', 'Submitted', 'Answer', 'File', 'Marks', 'Feedback', 'Status'],
      submissions.map((s) => [s.assignment.title, at(s.submittedAt), text(s.content, 300), fileCell(s.fileUrl), s.marks === null ? '—' : `${s.marks}/${s.assignment.totalMarks ?? '—'}`, text(s.feedback), s.status])),
    section('tests', 'Tests and results', ['Test', 'Started', 'Score', 'Percentage', 'Minutes', 'Status'],
      attempts.map((a) => [a.test.title, at(a.startedAt), a.scored === null ? '—' : `${a.scored}/${a.totalMarks ?? '—'}`, percent(a.percentage), a.timeSpentSec === null ? '—' : String(Math.round(a.timeSpentSec / 60)), a.status])),
    section('diagnostics', 'Diagnostic reports', ['Date', 'Exam', 'Percentage', 'Strong topics', 'Weak topics'],
      diagnostics.map((d) => [day(d.createdAt), d.examCategory, percent(d.percentage), text(d.strongTopics.join(', ')), text(d.weakTopics.join(', '))])),
    section('errors', 'Error notebook', ['Added', 'Question', 'Note', 'Resolved'],
      errors.map((e) => [day(e.createdAt), text(e.question.text), text(e.note), e.resolved ? 'Yes' : 'No'])),
    section('doubts', 'Doubts', ['Asked', 'Title', 'Question', 'Replies', 'Status'],
      doubts.map((d) => [at(d.createdAt), text(d.title), text(d.description, 300), text(d.replies.map((r) => `${person(r.user)}: ${r.content}`).join(' | '), 500), d.status])),
    section('plans', 'Study plans', ['Plan', 'Updated', 'Active'], plans.map((p) => [p.title, at(p.updatedAt), p.isActive ? 'Yes' : 'No'])),
    section('bookmarks', 'Bookmarks', ['Saved', 'Type', 'Note'], bookmarks.map((b) => [day(b.createdAt), b.entityType, text(b.note)])),
    section('certificates', 'Certificates', ['Issued', 'Title', 'Number'], certificates.map((c) => [day(c.issuedAt), c.title, c.certificateNo])),
    section('activities', 'Activity registrations', ['Registered', 'Activity', 'Status'], activities.map((a) => [day(a.createdAt), a.activity.title, a.status])),
    section('reviews', 'Course feedback', ['Sent', 'Course', 'Rating', 'Comment', 'Approved'],
      (await prisma.review.findMany({ where: { userId }, include: { course: { select: { title: true } } }, orderBy: { createdAt: 'desc' }, take }))
        .map((v) => [day(v.createdAt), v.course.title, `${v.rating}/5`, text(v.comment, 300), v.isApproved ? 'Yes' : 'No'])),
    await leaveSection([userId]),
    await scheduleSection({ role: 'student', userId }),
  ];

  if (showMoney) sections.push(...(await moneySections({ OR: [{ userId }, { studentId: profileId }] }, userId)));
  return [...sections, ...(await accountSections(userId))];
}

async function moneySections(invoiceWhere: { OR: object[] }, userId: string): Promise<RecordSection[]> {
  const [orders, invoices, refunds] = await Promise.all([
    prisma.order.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take }),
    prisma.feeInvoice.findMany({ where: invoiceWhere, orderBy: { createdAt: 'desc' }, take }),
    prisma.refundRequest.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take }),
  ]);
  return [
    section('orders', 'Online payments', ['Date', 'Order', 'Amount', 'Status'], orders.map((o) => [day(o.createdAt), o.orderNo, rupees(o.amount), o.status])),
    section('fees', 'Fees and invoices', ['Invoice', 'For', 'Amount', 'Paid', 'Due', 'Status'],
      invoices.map((i) => [i.invoiceNo, text(i.description), rupees(i.amountPaise - i.discountPaise), rupees(i.paidPaise), day(i.dueDate), i.status])),
    section('refunds', 'Refund requests', ['Asked', 'Amount', 'Reason', 'Status'],
      refunds.map((r) => [day(r.createdAt), rupees(r.amountPaise), text(r.reason), r.status])),
  ];
}

export async function teacherSections(userId: string, profileId: string): Promise<RecordSection[]> {
  const ownCourse = { OR: [{ creatorId: userId }, { instructorId: profileId }] };
  const [profile, courses, batches, slots, live, assignments, submissions, attendance, tests, questions, replies, requests, announcements] = await Promise.all([
    prisma.teacherProfile.findUniqueOrThrow({ where: { id: profileId } }),
    prisma.course.findMany({ where: ownCourse, include: { _count: { select: { enrolments: true, modules: true } } }, orderBy: { updatedAt: 'desc' }, take }),
    prisma.batch.findMany({ where: { teacherId: profileId }, include: { students: { include: { student: { select: { user: { select: { id: true, firstName: true, lastName: true } } } } } } }, take }),
    prisma.timetableSlot.findMany({ where: { teacherId: profileId }, include: { batch: { select: { name: true } } }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }], take }),
    prisma.liveSession.findMany({ where: { instructorId: profileId }, orderBy: { startTime: 'desc' }, take }),
    prisma.assignment.findMany({ where: { teacherId: profileId }, include: { _count: { select: { submissions: true } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.assignmentSubmission.findMany({ where: { assignment: { teacherId: profileId } }, include: { assignment: { select: { title: true, totalMarks: true } }, user: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { submittedAt: 'desc' }, take }),
    prisma.attendanceRecord.findMany({ where: { markedById: userId }, include: { student: { select: { user: names } }, batch: { select: { name: true } } }, orderBy: { date: 'desc' }, take }),
    prisma.test.findMany({ where: { course: ownCourse }, include: { _count: { select: { questions: true, attempts: true } } }, orderBy: { updatedAt: 'desc' }, take }),
    prisma.question.findMany({ where: { authorId: userId }, include: { subject: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.doubtReply.findMany({ where: { userId }, include: { doubt: { select: { title: true, user: names } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.changeRequest.findMany({ where: { requesterId: userId }, orderBy: { createdAt: 'desc' }, take }),
    prisma.auditLog.findMany({ where: { userId, action: 'TEACHER_ANNOUNCEMENT' }, orderBy: { createdAt: 'desc' }, take, select: { createdAt: true, newValue: true } }),
  ]);
  const students = batches.flatMap((b) => b.students.map((s) => ({ batch: b.name, status: s.status, user: s.student.user })));

  return [
    section('profile', 'Teacher profile', ['Field', 'Value'], [
      ['Qualification', text(profile.qualification)], ['Experience', text(profile.experience)], ['Subjects', text(profile.subjects.join(', '))],
      ['Specialisations', text(profile.specializations.join(', '))], ['Verified', profile.isVerified ? 'Yes' : 'No'], ['Shown on website', profile.showOnWebsite ? 'Yes' : 'No'],
    ]),
    section('courses', 'Courses and lessons', ['Course', 'Modules', 'Students', 'Status'],
      courses.map((c) => [c.title, String(c._count.modules), String(c._count.enrolments), c.status])),
    section('batches', 'Batches', ['Batch', 'Schedule', 'Students', 'Status'],
      batches.map((b) => [b.name, text(b.scheduleText), String(b.students.length), b.status])),
    section('students', 'Student roster', ['Student', 'Batch', 'Status'],
      students.map((s) => [link(person(s.user), `/users/${s.user.id}/record`), s.batch, s.status])),
    section('timetable', 'Timetable', ['Day', 'Time', 'Subject', 'Batch'],
      slots.map((s) => [['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][s.dayOfWeek - 1] ?? String(s.dayOfWeek), `${s.startTime}–${s.endTime}`, s.subjectName, s.batch.name])),
    section('live', 'Live classes', ['Class', 'Starts', 'Ends', 'Status'], live.map((l) => [l.title, at(l.startTime), at(l.endTime), l.status])),
    section('assignments', 'Assignments set', ['Assignment', 'Due', 'Submissions', 'Published'],
      assignments.map((a) => [a.title, at(a.dueDate), String(a._count.submissions), a.isPublished ? 'Yes' : 'No'])),
    section('submissions', 'Submissions and grading', ['Student', 'Assignment', 'Submitted', 'File', 'Marks', 'Feedback', 'Status'],
      submissions.map((s) => [link(person(s.user), `/users/${s.user.id}/record`), s.assignment.title, at(s.submittedAt), fileCell(s.fileUrl), s.marks === null ? '—' : `${s.marks}/${s.assignment.totalMarks ?? '—'}`, text(s.feedback), s.status])),
    section('attendance', 'Attendance marked', ['Date', 'Student', 'Session', 'Batch', 'Status'],
      attendance.map((a) => [day(a.date), person(a.student.user), text(a.sessionName), text(a.batch?.name), a.status])),
    section('tests', 'Tests in own courses', ['Test', 'Questions', 'Attempts', 'Published'],
      tests.map((t) => [t.title, String(t._count.questions), String(t._count.attempts), t.isPublished ? 'Yes' : 'No'])),
    section('questions', 'Questions written', ['Added', 'Question', 'Subject', 'Type', 'Published'],
      questions.map((q) => [day(q.createdAt), text(q.text), text(q.subject?.name), q.type, q.isPublished ? 'Yes' : 'No'])),
    section('doubts', 'Doubt replies', ['Replied', 'Student', 'Doubt', 'Reply'],
      replies.map((r) => [at(r.createdAt), person(r.doubt.user), text(r.doubt.title), text(r.content, 300)])),
    section('requests', 'Updates sent for approval', ['Sent', 'Change', 'Status', 'Review note'],
      requests.map((r) => [at(r.createdAt), text(r.summary), r.status, text(r.reviewNote)])),
    section('announcements', 'Announcements sent', ['Sent', 'Title', 'Message', 'Recipients'],
      announcements.map((a) => {
        const sent = a.newValue as { title?: string; message?: string; recipients?: number } | null;
        return [at(a.createdAt), text(sent?.title), text(sent?.message, 300), text(sent?.recipients)];
      })),
    section('library', 'Library uploads', ['Added', 'Title', 'Type', 'Shown'],
      (await prisma.resource.findMany({ where: { slug: { startsWith: `t-${userId}-` } }, orderBy: { createdAt: 'desc' }, take }))
        .map((m) => [day(m.createdAt), m.title, m.type, m.isPublished ? 'Yes' : 'No'])),
    await scheduleSection({ role: 'teacher', userId }),
    ...(await accountSections(userId)),
  ];
}

/** A parent's children, what the portal shows about each, and the parent's own messages. */
export async function parentSections(userId: string, showMoney: boolean): Promise<RecordSection[]> {
  const links = await prisma.parentStudent.findMany({
    where: { parent: { userId } },
    include: { student: { select: { id: true, class: { select: { name: true } }, user: { select: { id: true, firstName: true, lastName: true, email: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  // The parent portal shows nothing about a child until the child approves.
  const approved = links.filter((l) => l.verified);
  const childIds = approved.map((l) => l.student.id);
  const childUserIds = approved.map((l) => l.student.user.id);
  const childName = new Map(approved.map((l) => [l.student.id, person(l.student.user)]));

  const [attendance, submissions, attempts, enrolments] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { studentId: { in: childIds } }, orderBy: { date: 'desc' }, take }),
    prisma.assignmentSubmission.findMany({ where: { userId: { in: childUserIds } }, include: { user: names, assignment: { select: { title: true, totalMarks: true } } }, orderBy: { submittedAt: 'desc' }, take }),
    prisma.testAttempt.findMany({ where: { userId: { in: childUserIds }, status: { in: ['SUBMITTED', 'GRADED'] } }, include: { user: names, test: { select: { title: true } } }, orderBy: { createdAt: 'desc' }, take }),
    prisma.enrolment.findMany({ where: { userId: { in: childUserIds } }, include: { user: names, course: { select: { title: true } } }, orderBy: { enrolledAt: 'desc' }, take }),
  ]);

  const leave = await leaveSection(childUserIds);
  const sections = [
    leave,
    section('children', 'Children', ['Child', 'Email', 'Class', 'Link'],
      links.map((l) => [link(person(l.student.user), `/users/${l.student.user.id}/record`), l.student.user.email, text(l.student.class?.name), l.verified ? 'Approved' : 'Waiting for approval'])),
    section('progress', 'Academic progress', ['Child', 'Course', 'Progress', 'Status'],
      enrolments.map((e) => [person(e.user), e.course.title, percent(e.progress), e.status])),
    section('attendance', 'Attendance', ['Child', 'Date', 'Session', 'Status'],
      attendance.map((a) => [childName.get(a.studentId) ?? '—', day(a.date), text(a.sessionName), a.status])),
    section('assignments', 'Assignments', ['Child', 'Assignment', 'Submitted', 'Marks', 'Status'],
      submissions.map((s) => [person(s.user), s.assignment.title, at(s.submittedAt), s.marks === null ? '—' : `${s.marks}/${s.assignment.totalMarks ?? '—'}`, s.status])),
    section('tests', 'Test results', ['Child', 'Test', 'Date', 'Percentage'],
      attempts.map((a) => [person(a.user), a.test.title, at(a.submittedAt ?? a.createdAt), percent(a.percentage)])),
    section('schedule', 'Next two weeks', ['Child', 'Date', 'Time', 'Type', 'What'],
      (await Promise.all(approved.map(async (l) => (await getSchedule({ role: 'student', userId: l.student.user.id }))
        .map((e): Cell[] => [person(l.student.user), e.day, e.time || 'All day', e.kind, e.title])))).flat()),
  ];

  if (showMoney) sections.push(...(await moneySections({ OR: [{ userId }, { studentId: { in: childIds } }] }, userId)));
  return [...sections, ...(await accountSections(userId))];
}
