import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ENQUIRY_STATUSES } from './enquiry-status';
import { httpUrl, optionalPhone } from './fields';

/** Input rules for the admin APIs that are not already covered by their own schema. */

const text = (max = 200, min = 1) =>
  z.string({ required_error: 'This is required' }).trim().min(min, min > 1 ? `Use at least ${min} characters` : 'This is required').max(max, `Use at most ${max} characters`);
// Forms send "" for a field left empty.
const blank = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());
const optText = (max = 200) => blank(z.string().trim().max(max, `Use at most ${max} characters`));
const id = z.string({ required_error: 'Choose an option' }).trim().min(1, 'Choose an option').max(60);
const num = (min: number, max: number) =>
  z.coerce.number({ invalid_type_error: 'Enter a number' }).finite().min(min, `Must be at least ${min}`).max(max, `Must be at most ${max}`);
const int = (min: number, max: number) => num(min, max).int('Enter a whole number');
const date = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date');
const email = z.string().trim().toLowerCase().email('Enter a valid email').max(200);
const phone = optionalPhone.refine((v) => v !== '', 'This is required');
const link = blank(httpUrl);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');
const list = z.array(z.string().trim().min(1).max(100)).max(50).optional();
const MONEY_MAX = 10_000_000; // rupees

export const admissionActions = {
  ADD_FOLLOWUP: z.object({
    enquiryId: id,
    stage: blank(z.enum(ENQUIRY_STATUSES)),
    note: text(2000),
    nextFollowUpDate: blank(date),
  }),
  CREATE_APPLICATION: z.object({
    enquiryId: optText(60),
    studentName: text(200),
    email,
    phone,
    guardianName: optText(),
    guardianPhone: blank(optionalPhone),
    board: optText(100),
    classGrade: optText(50),
    programme: optText(),
    learningMode: optText(50),
    documentsVerified: z.boolean().optional(),
    status: optText(40),
    notes: optText(2000),
  }),
  UPDATE_APPLICATION: z.object({
    applicationId: id,
    status: optText(40),
    documentsVerified: z.boolean().optional(),
    notes: z.string().max(2000).optional(),
  }),
  APPROVE_AND_ENROL: z.object({ applicationId: id, batchId: optText(60), feeInr: blank(num(0, MONEY_MAX)) }),
};

export const cmsActions = {
  SAVE_SITE_CONFIG: z
    .object({
      configs: z.array(z.object({ key: text(100), value: z.unknown() })).max(100).optional(),
      key: optText(100),
      value: z.unknown().optional(),
    })
    .refine((v) => v.configs?.length || v.key, 'Nothing to save'),
  UPSERT_CMS: z.object({
    slug: text(120),
    sectionKey: text(100),
    title: text(200, 2),
    content: z.record(z.unknown(), { required_error: 'This is required' }),
    status: blank(z.enum(['PUBLISHED', 'DRAFT'])),
    summary: optText(300),
  }),
  CREATE_ACTIVITY: z.object({
    slug: optText(120),
    title: text(200, 3),
    category: optText(50),
    description: text(5000),
    eligibility: optText(1000),
    scheduleText: optText(300),
    location: optText(300),
    coordinator: optText(),
    capacity: blank(int(1, 10000)),
    registrationOpen: z.boolean().optional(),
    isPublished: z.boolean().optional(),
  }),
  CREATE_INSTITUTION: z.object({
    slug: optText(120),
    name: text(200, 3),
    type: blank(z.enum(['ENGINEERING', 'MEDICAL', 'UNIVERSITY', 'COLLEGE'])),
    location: optText(200),
    state: optText(100),
    officialWebsite: link,
    prospectusLink: link,
    description: optText(5000),
    entranceExams: list,
    coursesOffered: list,
    academicYear: optText(20),
  }),
  BROADCAST_NOTIFICATION: z.object({
    role: optText(40),
    title: text(150, 3),
    message: text(1000, 3),
    type: blank(z.enum(['INFO', 'SUCCESS', 'WARNING', 'ERROR', 'PAYMENT'])),
    link: blank(z.string().max(300).regex(/^(\/(?!\/)|https:\/\/)/, 'Use a page path like /student/tests or an https link')),
  }),
};

const examFields = {
  conductingAuth: z.string().trim().max(200).optional(),
  officialWebsite: z.union([z.literal(''), httpUrl]).optional(),
  academicYear: z.string().trim().max(20).optional(),
  status: blank(z.enum(['UPCOMING', 'APPLICATIONS_OPEN', 'CLOSED', 'COMPLETED', 'RESULTS', 'ARCHIVED'])),
};

export const examCreate = z.object({
  ...examFields,
  name: text(200, 3),
  shortName: text(60, 2),
  slug: optText(120),
  category: blank(z.enum(['ENGINEERING', 'MEDICAL', 'UNIVERSITY', 'PROFESSIONAL', 'OLYMPIAD'])),
  notificationLink: link,
});

export const examUpdate = z.object({
  ...examFields,
  id,
  name: optText(200),
  examDate: z.union([z.literal(''), z.null(), date]).optional(),
  applicationClose: z.union([z.literal(''), z.null(), date]).optional(),
});

export const invoiceCreate = z
  .object({
    userId: id,
    description: optText(300),
    amountInr: num(1, MONEY_MAX),
    discountInr: blank(num(0, MONEY_MAX)),
    paidInr: blank(num(0, MONEY_MAX)),
    scholarshipName: optText(),
    dueDate: blank(date),
  })
  .refine((v) => (v.discountInr ?? 0) <= v.amountInr, { message: 'Cannot be more than the amount', path: ['discountInr'] })
  .refine((v) => (v.paidInr ?? 0) <= v.amountInr - (v.discountInr ?? 0), { message: 'Cannot be more than the amount due', path: ['paidInr'] });

export const paymentActions = {
  MARK_INVOICE_PAID: z.object({ invoiceId: id }),
  REVIEW_REFUND: z.object({ refundId: id, status: z.enum(['APPROVED', 'REJECTED', 'PROCESSED']), adminNotes: optText(1000) }),
};

export const subjectActions = {
  CREATE_SUBJECT: z.object({
    name: text(100, 2),
    slug: optText(120),
    description: optText(1000),
    color: blank(z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Enter a colour like #2563eb')),
  }),
  CREATE_CHAPTER: z.object({ subjectId: id, name: text(150, 2), number: blank(int(1, 500)), description: optText(1000) }),
  CREATE_TOPIC: z.object({ chapterId: id, name: text(150, 2), number: blank(int(1, 500)), description: optText(1000) }),
};

export const subjectUpdate = z.object({ id, name: optText(100), description: z.string().max(1000).optional(), isActive: z.boolean().optional() });

export const testActions = {
  ADD_QUESTION_TO_TEST: z.object({ testId: id, questionId: id, sectionId: optText(60), marks: blank(num(0, 100)), negMarks: blank(num(0, 100)) }),
  PUBLISH_TEST: z.object({ testId: id, isPublished: z.boolean() }),
  CREATE_SECTION: z.object({ testId: id, title: text(150), instructions: optText(2000) }),
};

export const questionUpdate = z.object({
  isPublished: z.boolean().optional(),
  isReviewed: z.boolean().optional(),
  difficulty: blank(z.enum(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'])),
  explanation: z.string().max(5000).optional(),
});

export const tuitionActions = {
  CREATE_PROGRAMME: z.object({
    slug: optText(120),
    name: text(200, 3),
    programmeType: optText(40),
    academicLevel: optText(100),
    eligibleClasses: list,
    subjects: list,
    syllabusSummary: optText(5000),
    duration: optText(100),
    batchFormat: blank(z.enum(['ONLINE', 'OFFLINE', 'HYBRID', 'INDIVIDUAL', 'GROUP'])),
    timetableSummary: optText(500),
    feeAmount: blank(int(0, MONEY_MAX * 100)), // paise
    feePeriod: blank(z.enum(['MONTH', 'TERM', 'YEAR', 'COURSE'])),
    capacity: blank(int(1, 10000)),
    admissionOpen: z.boolean().optional(),
    isPublished: z.boolean().optional(),
  }),
  CREATE_BRANCH: z.object({
    name: text(150, 2),
    address: text(500, 5),
    city: optText(100),
    state: optText(100),
    phone: blank(optionalPhone),
    email: blank(email),
    hours: optText(200),
  }),
  CREATE_CLASSROOM: z.object({ branchId: id, name: text(100), capacity: blank(int(1, 1000)), equipment: optText(500) }),
  CREATE_BATCH: z.object({
    name: text(150, 2),
    code: optText(40),
    programmeId: optText(60),
    courseId: optText(60),
    branchId: optText(60),
    classroomId: optText(60),
    teacherId: optText(60),
    mode: blank(z.enum(['ONLINE', 'OFFLINE', 'HYBRID'])),
    scheduleText: optText(300),
    startDate: blank(date),
    capacity: blank(int(1, 1000)),
    feePaise: blank(int(0, MONEY_MAX * 100)),
    status: blank(z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED'])),
  }),
  ADD_TIMETABLE_SLOT: z
    .object({
      batchId: id,
      dayOfWeek: int(1, 7),
      startTime: time,
      endTime: time,
      subjectName: text(100),
      teacherId: optText(60),
      classroomId: optText(60),
      topic: optText(200),
    })
    .refine((v) => v.endTime > v.startTime, { message: 'Must be after the start time', path: ['endTime'] }),
  ALLOCATE_STUDENT: z.object({ batchId: id, studentId: id }),
  CREATE_HOLIDAY: z.object({ title: text(150), date, branchId: optText(60), description: optText(500) }),
};

const LABELS: Record<string, string> = { amountInr: 'Amount', discountInr: 'Discount', paidInr: 'Paid amount', userId: 'Student', feeInr: 'Fee', feeAmount: 'Fee', dayOfWeek: 'Day' };
const label = (field: string) =>
  LABELS[field] ?? field.replace(/Id$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ (\w)/g, (m) => m.toLowerCase());

/** Check a request body. On failure returns a 400 whose `error` can be shown to the person as it is. */
export function check<S extends z.ZodTypeAny>(schema: S, body: unknown): { data: z.output<S>; error?: never } | { error: NextResponse; data?: never } {
  const parsed = schema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  const message = parsed.error.issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${label(String(i.path[0]))}: ${i.message}` : i.message))
    .join('. ');
  return { error: NextResponse.json({ error: message, details: parsed.error.flatten().fieldErrors }, { status: 400 }) };
}

/** Like `check`, for routes that pick the rules from `body.action`. */
export function checkAction<M extends Record<string, z.ZodTypeAny>>(actions: M, body: { action?: unknown }) {
  const action = String(body?.action ?? '');
  if (!Object.prototype.hasOwnProperty.call(actions, action)) {
    return { error: NextResponse.json({ error: 'Unsupported action' }, { status: 400 }) };
  }
  return check(actions[action as keyof M], body);
}

/** Turn the database's "duplicate" and "missing record" errors into readable responses; null for anything else. */
export function dataError(error: unknown): NextResponse | null {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'P2002') return NextResponse.json({ error: 'An entry with these details already exists.' }, { status: 409 });
  if (code === 'P2003' || code === 'P2025') return NextResponse.json({ error: 'The selected record no longer exists. Refresh the page.' }, { status: 404 });
  return null;
}
