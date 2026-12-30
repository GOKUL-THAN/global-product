import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { attachment, StorageService, type UploadedBlob } from '../common/storage.service';
import { PeopleService } from '../people/people.service';
import { nextCode } from '../common/sequence';
import type { AuthUser } from '../common/auth.types';
import * as d from './recruit.dto';

const NEXT: Record<string, string[]> = {
  APPLIED: ['SCREENING', 'INTERVIEW', 'REJECTED'],
  SCREENING: ['INTERVIEW', 'REJECTED'],
  INTERVIEW: ['OFFER', 'REJECTED'],
  OFFER: ['REJECTED'],
};

const cleanTags = (tags?: string[]) => [...new Set((tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))];

@Injectable()
export class RecruitService {
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService,
    private notices: NotificationService, private storage: StorageService, private people: PeopleService) {}

  private log(u: AuthUser, action: string, entityId: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `recruit.${action}`, entity: 'recruit', entityId, metadata });
  }
  private isAdmin(u: AuthUser) { return u.permissions.has('recruit.admin'); }
  /** Offered salary is shown to Recruit admins only. */
  private redact<T extends { offeredMonthlyPaise: bigint | null }>(u: AuthUser, a: T) {
    return this.isAdmin(u) ? a : { ...a, offeredMonthlyPaise: null };
  }

  // ───────── jobs ─────────
  departments(u: AuthUser) { return this.prisma.hrDepartment.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' }, select: { id: true, name: true } }); }
  async jobs(u: AuthUser) {
    const rows = await this.prisma.recJob.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, include: { applications: { select: { stage: true } } } });
    return rows.map(({ applications, ...j }) => ({ ...j, applications: applications.length, hired: applications.filter((a) => a.stage === 'HIRED').length }));
  }
  async createJob(u: AuthUser, b: d.JobDto) {
    if (b.departmentId && !(await this.prisma.hrDepartment.findFirst({ where: { id: b.departmentId, organizationId: u.organizationId } }))) throw new BadRequestException('departmentId not found');
    const job = await this.prisma.$transaction(async (tx) => tx.recJob.create({ data: { ...b, organizationId: u.organizationId, createdById: u.id, code: await nextCode(tx, u.organizationId, 'JOB') } }));
    await this.log(u, 'job.created', job.id);
    return job;
  }
  async patchJob(u: AuthUser, id: string, b: d.JobPatchDto) {
    if (!(await this.prisma.recJob.findFirst({ where: { id, organizationId: u.organizationId } }))) throw new NotFoundException('Job not found');
    if (b.departmentId && !(await this.prisma.hrDepartment.findFirst({ where: { id: b.departmentId, organizationId: u.organizationId } }))) throw new BadRequestException('departmentId not found');
    const job = await this.prisma.recJob.update({ where: { id }, data: { departmentId: b.departmentId, location: b.location, employmentType: b.employmentType, title: b.title, openings: b.openings, status: b.status, description: b.description, scorecard: b.scorecard } });
    await this.log(u, 'job.updated', id);
    return job;
  }

  // ───────── candidates ─────────
  async candidates(u: AuthUser, q: d.RecQuery) {
    const rows = await this.prisma.recCandidate.findMany({
      where: { organizationId: u.organizationId, ...(q.tag ? { tags: { has: q.tag.trim().toLowerCase() } } : {}), ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }] } : {}) },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    return rows.map(({ resumeKey, ...c }) => ({ ...c, hasResume: !!resumeKey }));
  }
  async createCandidate(u: AuthUser, b: d.CandidateDto) {
    const email = b.email.toLowerCase();
    if (await this.prisma.recCandidate.findUnique({ where: { organizationId_email: { organizationId: u.organizationId, email } } })) throw new ConflictException('A candidate with that email already exists');
    const c = await this.prisma.recCandidate.create({ data: { ...b, tags: cleanTags(b.tags), email, organizationId: u.organizationId } });
    await this.log(u, 'candidate.created', c.id);
    return c;
  }
  /** Tags are how a talent pool is kept: tag a candidate, then filter by it when a job opens. */
  async patchCandidate(u: AuthUser, id: string, b: d.CandidatePatchDto) {
    await this.candidate(u, id);
    const { resumeKey, ...c } = await this.prisma.recCandidate.update({ where: { id }, data: { ...b, tags: b.tags && cleanTags(b.tags) } });
    await this.log(u, 'candidate.updated', id);
    return { ...c, hasResume: !!resumeKey };
  }
  private async candidate(u: AuthUser, id: string) {
    const c = await this.prisma.recCandidate.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!c) throw new NotFoundException('Candidate not found');
    return c;
  }
  async uploadResume(u: AuthUser, id: string, file?: UploadedBlob) {
    await this.candidate(u, id);
    const s = await this.storage.put(u.organizationId, file);
    await this.prisma.recCandidate.update({ where: { id }, data: { resumeKey: s.storageKey, resumeName: s.name, resumeMime: s.mimeType } });
    await this.log(u, 'candidate.resume_uploaded', id);
    return { uploaded: true, name: s.name };
  }
  async resume(u: AuthUser, id: string) {
    const c = await this.candidate(u, id);
    if (!c.resumeKey) throw new NotFoundException('No resume uploaded');
    return attachment(await this.storage.get(u.organizationId, c.resumeKey), c.resumeName!, c.resumeMime!);
  }

  // ───────── applications ─────────
  async applications(u: AuthUser, q: d.RecQuery) {
    const rows = await this.prisma.recApplication.findMany({
      where: { organizationId: u.organizationId, jobId: q.jobId, stage: q.stage }, orderBy: { createdAt: 'desc' }, take: 500,
      include: { candidate: { select: { id: true, fullName: true, email: true, resumeName: true } }, job: { select: { id: true, code: true, title: true } } },
    });
    return rows.map((a) => this.redact(u, a));
  }
  async application(u: AuthUser, id: string) {
    const a = await this.prisma.recApplication.findFirst({ where: { id, organizationId: u.organizationId }, include: { candidate: true, job: true, interviews: { orderBy: { at: 'asc' } } } });
    if (!a) throw new NotFoundException('Application not found');
    const users = await this.prisma.user.findMany({ where: { id: { in: a.interviews.map((i) => i.interviewerId) } }, select: { id: true, fullName: true } });
    const { resumeKey, ...candidate } = a.candidate;
    return this.redact(u, { ...a, candidate: { ...candidate, hasResume: !!resumeKey }, interviews: a.interviews.map((i) => ({ ...i, interviewer: users.find((x) => x.id === i.interviewerId)?.fullName })) });
  }
  async apply(u: AuthUser, b: d.ApplicationDto) {
    const job = await this.prisma.recJob.findFirst({ where: { id: b.jobId, organizationId: u.organizationId } });
    if (!job) throw new BadRequestException('jobId not found');
    if (job.status !== 'OPEN') throw new ConflictException('This job is not open for applications');
    await this.candidate(u, b.candidateId);
    if (await this.prisma.recApplication.findUnique({ where: { jobId_candidateId: { jobId: b.jobId, candidateId: b.candidateId } } })) throw new ConflictException('This candidate has already applied for that job');
    const a = await this.prisma.recApplication.create({ data: { organizationId: u.organizationId, jobId: b.jobId, candidateId: b.candidateId } });
    await this.log(u, 'application.created', a.id);
    return this.application(u, a.id);
  }
  async setStage(u: AuthUser, id: string, b: d.StageDto) {
    const a = await this.application(u, id);
    if (!NEXT[a.stage]?.includes(b.stage)) throw new ConflictException(`An application cannot move from ${a.stage} to ${b.stage}`);
    if (b.stage === 'REJECTED' && !b.reason) throw new BadRequestException('A reason is required when rejecting');
    if (b.offeredMonthlyPaise !== undefined && (!this.isAdmin(u) || b.stage !== 'OFFER')) throw new ForbiddenException('Only Recruit admins can record an offered salary, when making an offer');
    const n = await this.prisma.recApplication.updateMany({ where: { id, stage: a.stage }, data: { stage: b.stage, rejectReason: b.reason, offeredMonthlyPaise: b.offeredMonthlyPaise === undefined ? undefined : BigInt(b.offeredMonthlyPaise) } });
    if (!n.count) throw new ConflictException('The application changed — please refresh');
    await this.log(u, 'application.stage', id, { from: a.stage, to: b.stage });
    return this.application(u, id);
  }

  // ───────── interviews ─────────
  /** People who can be asked to interview. */
  async interviewers(u: AuthUser) {
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, select: { userId: true } });
    return this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } });
  }
  async schedule(u: AuthUser, applicationId: string, b: d.InterviewDto) {
    const a = await this.application(u, applicationId);
    if (['HIRED', 'REJECTED'].includes(a.stage)) throw new ConflictException('This application is closed');
    if (!(await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: b.interviewerId, status: 'ACTIVE' } }))) throw new BadRequestException('interviewerId is not an active member');
    const i = await this.prisma.recInterview.create({ data: { organizationId: u.organizationId, applicationId, at: new Date(b.at), interviewerId: b.interviewerId, mode: b.mode ?? 'VIDEO' } });
    await this.log(u, 'interview.scheduled', i.id);
    await this.notices.notify(u.organizationId, [b.interviewerId], { title: 'You have an interview to take', body: `${a.candidate.fullName} – ${a.job.title}`, link: `/recruit/applications/${applicationId}` }, u.id);
    return this.application(u, applicationId);
  }
  async feedback(u: AuthUser, id: string, b: d.FeedbackDto) {
    const i = await this.prisma.recInterview.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!i) throw new NotFoundException('Interview not found');
    if (i.interviewerId !== u.id && !this.isAdmin(u)) throw new ForbiddenException('Only the interviewer or a Recruit admin can record feedback');
    const app = await this.prisma.recApplication.findFirstOrThrow({ where: { id: i.applicationId, organizationId: u.organizationId }, include: { job: { select: { scorecard: true } } } });
    const given = b.scores?.map((x) => x.criterion) ?? [];
    if (new Set(given).size !== given.length || given.some((c) => !app.job.scorecard.includes(c))) throw new BadRequestException("Scores must be for this job's scorecard, once each");
    const scores = b.scores?.map((x) => ({ criterion: x.criterion, score: x.score }));
    const n = await this.prisma.recInterview.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: b.status, rating: b.rating, recommendation: b.recommendation, feedback: b.feedback, scores } });
    if (!n.count) throw new ConflictException('This interview is already closed');
    await this.log(u, 'interview.feedback', id);
    return this.application(u, i.applicationId);
  }

  // ───────── hire → People ─────────
  /** Turns an offered candidate into an employee. The employee and the HIRED stage are written together or not at all. */
  async hire(u: AuthUser, id: string, b: d.HireDto) {
    const hasPeople = u.permissions.has('people.write') && (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'people');
    if (!hasPeople) throw new ForbiddenException('Hiring creates an employee record, which needs People write access');
    const a = await this.application(u, id);
    const raw = await this.prisma.recApplication.findUniqueOrThrow({ where: { id } });
    if (a.stage !== 'OFFER') throw new ConflictException('Only an application at the offer stage can be hired');
    const employeeId = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.recApplication.updateMany({ where: { id, stage: 'OFFER' }, data: { updatedAt: new Date() } });
      if (!claimed.count) throw new ConflictException('The application changed — please refresh');
      const emp = await this.people.createEmployeeTx(tx, u, {
        fullName: a.candidate.fullName, email: a.candidate.email, phone: a.candidate.phone ?? undefined,
        departmentId: a.job.departmentId ?? undefined, designation: b.designation ?? a.job.title,
        employmentType: a.job.employmentType, workLocation: a.job.location ?? undefined, joinDate: b.joinDate, managerId: b.managerId,
      }, raw.offeredMonthlyPaise ?? 0n);
      await tx.recApplication.update({ where: { id }, data: { stage: 'HIRED', employeeId: emp.id } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'recruit.application.hired', payload: { applicationId: id } } });
      const hired = await tx.recApplication.count({ where: { jobId: a.jobId, stage: 'HIRED' } });
      if (hired >= a.job.openings) await tx.recJob.update({ where: { id: a.jobId }, data: { status: 'CLOSED' } });
      return emp.id;
    });
    await this.log(u, 'application.hired', id, { employeeId });
    return this.application(u, id);
  }

  async report(u: AuthUser) {
    const [byStage, hired, jobs] = await Promise.all([
      this.prisma.recApplication.groupBy({ by: ['stage'], where: { organizationId: u.organizationId }, _count: true }),
      this.prisma.recApplication.findMany({ where: { organizationId: u.organizationId, stage: 'HIRED' }, select: { createdAt: true, updatedAt: true } }),
      this.prisma.recJob.count({ where: { organizationId: u.organizationId, status: 'OPEN' } }),
    ]);
    const days = hired.map((h) => (h.updatedAt.getTime() - h.createdAt.getTime()) / 86400e3);
    return {
      openJobs: jobs, byStage: Object.fromEntries(d.STAGES.map((s) => [s, byStage.find((x) => x.stage === s)?._count ?? 0])),
      hires: hired.length, avgDaysToHire: days.length ? Math.round((days.reduce((s, x) => s + x, 0) / days.length) * 10) / 10 : null,
    };
  }
}
