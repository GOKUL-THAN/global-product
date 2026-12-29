import { NextRequest, NextResponse } from 'next/server';
import { tuitionActions, checkAction, dataError } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('tuitions:manage');

    const [programmes, branches, batches, holidays, teachers, students, courses] = await Promise.all([
      prisma.tuitionProgramme.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      prisma.branch.findMany({ include: { classrooms: true }, orderBy: { name: 'asc' } }),
      prisma.batch.findMany({
        include: {
          programme: { select: { name: true } },
          course: { select: { title: true } },
          branch: { select: { name: true } },
          classroom: { select: { name: true } },
          teacher: { include: { user: { select: { firstName: true, lastName: true } } } },
          timetable: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
          students: {
            include: {
              student: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.holiday.findMany({ orderBy: { date: 'asc' } }),
      prisma.teacherProfile.findMany({
        include: { user: { select: { firstName: true, lastName: true } } },
      }),
      prisma.studentProfile.findMany({
        include: { user: { select: { firstName: true, lastName: true, email: true } } },
        take: 200,
      }),
      prisma.course.findMany({
        where: { status: 'PUBLISHED' },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
      }),
    ]);

    return NextResponse.json({ programmes, branches, batches, holidays, teachers, students, courses });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load tuition management data' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('tuitions:manage');
    const body = await readBody(request);
    const invalid = checkAction(tuitionActions, body).error;
    if (invalid) return invalid;
    const action = body?.action as string;

    if (action === 'CREATE_PROGRAMME') {
      const slug = (body.slug || body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const prog = await prisma.tuitionProgramme.create({
        data: {
          slug: slug || `prog-${Date.now()}`,
          name: body.name,
          programmeType: body.programmeType || 'SCHOOL_TUITION',
          academicLevel: body.academicLevel || 'Classes 6-12',
          eligibleClasses: Array.isArray(body.eligibleClasses) ? body.eligibleClasses : [],
          subjects: Array.isArray(body.subjects) ? body.subjects : [],
          syllabusSummary: body.syllabusSummary || null,
          duration: body.duration || null,
          batchFormat: body.batchFormat || 'HYBRID',
          timetableSummary: body.timetableSummary || null,
          feeAmount: Number(body.feeAmount || 0),
          feePeriod: body.feePeriod || 'MONTH',
          capacity: body.capacity ? Number(body.capacity) : null,
          admissionOpen: body.admissionOpen ?? true,
          isPublished: body.isPublished ?? true,
        },
      });
      await prisma.auditLog.create({
        data: { userId: admin.id, action: 'CREATE_PROGRAMME', entity: 'TuitionProgramme', entityId: prog.id },
      }).catch(() => {});
      return NextResponse.json({ programme: prog }, { status: 201 });
    }

    if (action === 'CREATE_BRANCH') {
      const slug = (body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const branch = await prisma.branch.create({
        data: {
          name: body.name,
          slug: `${slug}-${Date.now()}`,
          address: body.address,
          city: body.city || 'Chennai',
          state: body.state || 'Tamil Nadu',
          phone: body.phone || null,
          email: body.email || null,
          hours: body.hours || null,
        },
      });
      return NextResponse.json({ branch }, { status: 201 });
    }

    if (action === 'CREATE_CLASSROOM') {
      const classroom = await prisma.classroom.create({
        data: {
          branchId: body.branchId,
          name: body.name,
          capacity: Number(body.capacity || 15),
          equipment: body.equipment || null,
        },
      });
      return NextResponse.json({ classroom }, { status: 201 });
    }

    if (action === 'CREATE_BATCH') {
      const batch = await prisma.batch.create({
        data: {
          name: body.name,
          code: body.code || `B-${Date.now().toString().slice(-6)}`,
          programmeId: body.programmeId || null,
          courseId: body.courseId || null,
          branchId: body.branchId || null,
          classroomId: body.classroomId || null,
          teacherId: body.teacherId || null,
          mode: body.mode || 'HYBRID',
          scheduleText: body.scheduleText || null,
          startDate: body.startDate ? new Date(body.startDate) : null,
          capacity: Number(body.capacity || 15),
          feePaise: Number(body.feePaise || 0),
          status: body.status || 'ACTIVE',
        },
      });
      return NextResponse.json({ batch }, { status: 201 });
    }

    if (action === 'ADD_TIMETABLE_SLOT') {
      // Conflict check for classroom or teacher on same dayOfWeek & overlapping time
      const dayOfWeek = Number(body.dayOfWeek);
      const startTime = String(body.startTime);
      const endTime = String(body.endTime);

      if (body.teacherId || body.classroomId) {
        const existingSlots = await prisma.timetableSlot.findMany({
          where: {
            dayOfWeek,
            OR: [
              ...(body.teacherId ? [{ teacherId: body.teacherId }] : []),
              ...(body.classroomId ? [{ classroomId: body.classroomId }] : []),
            ],
          },
        });
        const conflict = existingSlots.find(
          (s) => startTime < s.endTime && endTime > s.startTime
        );
        if (conflict) {
          return NextResponse.json(
            { error: 'Scheduling conflict detected for selected teacher or classroom at this time.' },
            { status: 409 }
          );
        }
      }

      const slot = await prisma.timetableSlot.create({
        data: {
          batchId: body.batchId,
          dayOfWeek,
          startTime,
          endTime,
          subjectName: body.subjectName,
          teacherId: body.teacherId || null,
          classroomId: body.classroomId || null,
          topic: body.topic || null,
        },
      });
      return NextResponse.json({ slot }, { status: 201 });
    }

    if (action === 'ALLOCATE_STUDENT') {
      const batch = await prisma.batch.findUnique({
        where: { id: body.batchId },
        include: { _count: { select: { students: { where: { status: 'ACTIVE' } } } } },
      });
      if (!batch) return NextResponse.json({ error: 'Batch not found' }, { status: 404 });
      if (batch._count.students >= batch.capacity) {
        return NextResponse.json({ error: 'Batch is at full capacity' }, { status: 409 });
      }
      const allocation = await prisma.batchStudent.upsert({
        where: { batchId_studentId: { batchId: body.batchId, studentId: body.studentId } },
        create: { batchId: body.batchId, studentId: body.studentId, status: 'ACTIVE' },
        update: { status: 'ACTIVE' },
      });
      return NextResponse.json({ allocation }, { status: 201 });
    }

    if (action === 'CREATE_HOLIDAY') {
      const holiday = await prisma.holiday.create({
        data: {
          title: body.title,
          date: new Date(body.date),
          branchId: body.branchId || null,
          description: body.description || null,
        },
      });
      return NextResponse.json({ holiday }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    console.error('Admin tuitions POST error:', err);
    return NextResponse.json({ error: 'Operation failed' }, { status: 500 });
  }
}
