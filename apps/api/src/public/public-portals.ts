import { Body, Controller, Get, Injectable, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/auth.types';

export class PublicApplyDto {
  @IsUUID()
  jobId: string;

  @IsString()
  @Length(2, 120)
  fullName: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @Length(0, 30)
  phone?: string;
}

@Injectable()
export class PublicPortalsService {
  constructor(private prisma: PrismaService) {}

  private async activeOrg(slug: string, productKey: string) {
    const org = await this.prisma.organization.findUnique({
      where: { slug },
      select: { id: true, name: true, slug: true },
    });
    if (!org) throw new NotFoundException('Portal not found');
    const sub = await this.prisma.subscription.findFirst({
      where: { organizationId: org.id, status: 'ACTIVE', product: { key: productKey } },
      select: { id: true },
    });
    if (!sub) throw new NotFoundException('Portal not found');
    return org;
  }

  async helpCentre(slug: string, q?: string) {
    const org = await this.activeOrg(slug, 'desk');
    const query = (q ?? '').trim();
    const articles = await this.prisma.deskArticle.findMany({
      where: {
        organizationId: org.id,
        status: 'PUBLISHED',
        ...(query
          ? {
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { body: { contains: query, mode: 'insensitive' } },
                { category: { contains: query, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ category: 'asc' }, { updatedAt: 'desc' }],
      select: { id: true, title: true, body: true, category: true, updatedAt: true },
      take: 100,
    });
    return { organization: org, articles };
  }

  async careers(slug: string) {
    const org = await this.activeOrg(slug, 'recruit');
    const jobs = await this.prisma.recJob.findMany({
      where: { organizationId: org.id, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        title: true,
        location: true,
        employmentType: true,
        openings: true,
        description: true,
        createdAt: true,
      },
      take: 100,
    });
    return { organization: org, jobs };
  }

  async apply(slug: string, dto: PublicApplyDto) {
    const org = await this.activeOrg(slug, 'recruit');
    const job = await this.prisma.recJob.findFirst({
      where: { id: dto.jobId, organizationId: org.id, status: 'OPEN' },
    });
    if (!job) throw new NotFoundException('Job opening not found or closed');

    const email = dto.email.trim().toLowerCase();
    return this.prisma.$transaction(async (tx) => {
      let candidate = await tx.recCandidate.findFirst({
        where: { organizationId: org.id, email },
      });
      if (!candidate) {
        candidate = await tx.recCandidate.create({
          data: {
            organizationId: org.id,
            fullName: dto.fullName.trim(),
            email,
            phone: dto.phone?.trim() || null,
            source: 'CAREERS_PORTAL',
          },
        });
      }
      const existing = await tx.recApplication.findFirst({
        where: { organizationId: org.id, jobId: job.id, candidateId: candidate.id },
      });
      // Same answer as a first application: the form must not reveal whether an address has applied before.
      if (existing) return { applicationId: undefined, message: `Application submitted for ${job.title}` };

      const app = await tx.recApplication.create({
        data: {
          organizationId: org.id,
          jobId: job.id,
          candidateId: candidate.id,
          stage: 'APPLIED',
        },
      });
      return { applicationId: app.id, message: `Application submitted for ${job.title}` };
    });
  }
}

@ApiTags('public')
@Controller('public')
export class PublicPortalsController {
  constructor(private s: PublicPortalsService) {}

  @Public()
  @Get('help/:slug')
  help(@Param('slug') slug: string, @Query('q') q?: string) {
    return this.s.helpCentre(slug, q);
  }

  @Public()
  @Get('careers/:slug')
  careers(@Param('slug') slug: string) {
    return this.s.careers(slug);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('careers/:slug/apply')
  apply(@Param('slug') slug: string, @Body() body: PublicApplyDto) {
    return this.s.apply(slug, body);
  }
}
