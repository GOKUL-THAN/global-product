import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app, { swagger: true });
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000); // hosts such as Render set PORT
  await app.listen(port);
  new Logger('Bootstrap').log(`API on http://localhost:${port}  (Swagger: /docs)`);
}
bootstrap();
