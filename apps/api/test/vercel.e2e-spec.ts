import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

describe('serverless hosting', () => {
  let app: INestApplication;
  beforeAll(async () => {
    process.env.COOKIE_PATH = '/api/auth';
    app = (await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterAll(async () => { delete process.env.COOKIE_PATH; delete process.env.CRON_SECRET; await app.close(); });

  it('runs background jobs only for a caller with the cron secret', async () => {
    const http = app.getHttpServer();
    await request(http).get('/cron/tick').expect(401); // no secret configured: always off
    process.env.CRON_SECRET = 'test-cron-secret';
    await request(http).get('/cron/tick').set('authorization', 'Bearer wrong').expect(401);
    const res = await request(http).get('/cron/tick').set('authorization', 'Bearer test-cron-secret').expect(200);
    expect(res.body).toHaveProperty('billing');
  });

  it('scopes the refresh cookie to the configured path', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register')
      .send({ email: `cookie-${Date.now()}@example.test`, password: 'Sup3r-Secret-Pass!', fullName: 'Cookie Test', organizationName: 'Cookie Org' }).expect(201);
    expect(String(res.headers['set-cookie'])).toContain('Path=/api/auth');
  });
});
