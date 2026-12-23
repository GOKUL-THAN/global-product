import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { loadEnv } from './common/env';
import { runAfterRequests } from './platform/serverless';

// Money is stored as BigInt paise; amounts are capped at 1e12 so Number() is exact.
(BigInt.prototype as any).toJSON = function () { return Number(this); };

export function configureApp(app: INestApplication, opts: { swagger?: boolean } = {}) {
  const env = loadEnv();
  app.use(helmet());
  app.use(cookieParser());
  if (process.env.VERCEL) runAfterRequests(app);
  app.enableCors({ origin: env.webOrigin, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1);
  if (opts.swagger) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Global Minds API').setVersion('0.1').addBearerAuth().build());
    SwaggerModule.setup('docs', app, doc);
  }
  return app;
}
