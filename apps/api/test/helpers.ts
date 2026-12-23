import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';
import { MailService } from '../src/common/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

export const PW = 'Str0ngPassw0rd!';
export async function createApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  return { app, mail: app.get(MailService), prisma: app.get(PrismaService), http: () => request(app.getHttpServer()) };
}
let n = 0;
export const uniq = (p: string) => `${p}${Date.now()}${n++}`;
export async function registerOrg(http: () => request.Agent | any, name = 'Org') {
  const email = `${uniq('u')}@test.dev`;
  const res = await http().post('/auth/register').send({ fullName: 'Test Admin', email, password: PW, organizationName: `${name} ${uniq('')}` }).expect(201);
  return { email, ...res.body } as { email: string; accessToken: string; refreshToken: string; organizationId: string };
}
export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
