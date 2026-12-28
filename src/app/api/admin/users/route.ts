import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import prisma from '@/lib/db';
import { generateResetToken, hashPassword } from '@/lib/auth';
import { readBody } from '@/lib/apiAuth';
import { appUrl, findStudents, issueSetupLink } from '@/lib/accounts';
import { newLoginId } from '@/lib/userIds';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const optional = (max: number) => z.string().trim().max(max).optional().or(z.literal('').transform(() => undefined));

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().trim().email().toLowerCase(),
  phone: optional(30),
  role: z.enum(['STUDENT', 'PARENT', 'TEACHER', 'ACADEMIC_ADMIN']).default('STUDENT'),
  courseId: optional(60),
  classId: optional(60),
  section: optional(30),
  academicYear: optional(20),
  dateOfBirth: optional(10).refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v) < new Date()), 'Enter a date of birth in the past'),
  department: optional(100),
  employeeId: optional(40),
  subjects: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  relationship: optional(40),
  students: z.array(z.string().trim().min(1).max(254)).max(10).optional(),
});

const userRoles = [
  'STUDENT',
  'PARENT',
  'TEACHER',
  'MENTOR',
  'CONTENT_EDITOR',
  'ACADEMIC_ADMIN',
  'FINANCE_ADMIN',
  'SUPER_ADMIN',
] as const;

export async function GET(request: NextRequest) {
  try {
    await requireAuth(['ACADEMIC_ADMIN', 'SUPER_ADMIN']);

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(100, parseInt(searchParams.get('limit') ?? '50', 10));
    const requestedRole = searchParams.get('role');
    const role = userRoles.find((item) => item === requestedRole);
    const status = searchParams.get('status') ?? undefined;
    const search = searchParams.get('q') ?? undefined;

    const where = {
      ...(role ? { role } : {}),
      ...(status ? { status: status as 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'PENDING_VERIFICATION' } : {}),
      ...(search ? {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
        ],
      } : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true, email: true, firstName: true, lastName: true,
          role: true, status: true, emailVerified: true,
          createdAt: true, lastLoginAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    return NextResponse.json({
      users,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN'))
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAuth(['ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    const parsed = createSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message, details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const data = parsed.data;
    const { role } = data;
    if (role === 'ACADEMIC_ADMIN' && admin.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Only a Super Admin can create admin accounts' }, { status: 403 });
    }

    const base = appUrl();
    if (!base) {
      console.error('Cannot create account: NEXT_PUBLIC_APP_URL is not configured.');
      return NextResponse.json({ error: 'Account setup links are not configured.' }, { status: 500 });
    }

    if (data.courseId && role === 'STUDENT' && !(await prisma.course.count({ where: { id: data.courseId, status: 'PUBLISHED' } }))) {
      return NextResponse.json({ error: 'Published course not found.' }, { status: 404 });
    }
    const children = role === 'PARENT' ? await findStudents(data.students ?? []) : { ids: [], missing: [] };
    if (children.missing.length) {
      return NextResponse.json({ error: `No student found for: ${children.missing.join(', ')}` }, { status: 400 });
    }

    const passwordHash = await hashPassword(generateResetToken());
    const loginId = newLoginId(role);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone ?? null,
          passwordHash,
          role,
          status: 'PENDING_VERIFICATION',
          emailVerified: false,
          detail: {
            create: {
              loginId,
              section: data.section,
              department: data.department,
              employeeId: data.employeeId,
              relationship: data.relationship,
            },
          },
          ...(role === 'STUDENT'
            ? {
                studentProfile: {
                  create: {
                    classId: data.classId,
                    academicYear: data.academicYear,
                    dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
                  },
                },
              }
            : role === 'PARENT'
            ? { parentProfile: { create: { children: { create: children.ids.map((studentId) => ({ studentId, verified: true })) } } } }
            : role === 'TEACHER'
            ? { teacherProfile: { create: { subjects: data.subjects ?? [] } } }
            : {}),
        },
        select: { id: true, firstName: true, lastName: true, email: true, status: true },
      });
      if (data.courseId && role === 'STUDENT') {
        await tx.enrolment.create({ data: { userId: user.id, courseId: data.courseId } });
      }
      // Written with the account: sign-in requires proof that an administrator created it.
      await tx.auditLog.create({
        data: { userId: admin.id, userRole: admin.role, action: `CREATE_${role}_ACCOUNT`, entity: 'User', entityId: user.id, newValue: { email: user.email, role, loginId } },
      });
      return user;
    });

    const link = await issueSetupLink(created.id, base);
    return NextResponse.json({ student: { ...created, loginId }, ...link }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && (error.message === 'UNAUTHORIZED' || error.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: error.message }, { status: error.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const field = String(error.meta?.target).includes('employeeId') ? 'employee ID' : 'email address';
      return NextResponse.json({ error: `An account already exists for that ${field}.` }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      return NextResponse.json({ error: 'That class was not found.' }, { status: 400 });
    }
    console.error('Create account error:', error);
    return NextResponse.json({ error: 'Failed to create the account.' }, { status: 500 });
  }
}
