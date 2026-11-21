import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // 1. Helmet HTTP Security Headers (Protects against XSS, clickjacking, MIME-sniffing)
  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows cross-origin media streaming & YouTube iframes
      crossOriginEmbedderPolicy: false,
    }),
  );

  // 2. Request Payload Size Limit (Mitigates Denial of Service memory exhaustion)
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  // 3. CORS Configuration
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // 4. Global Security Exception Filter (Prevents leaking stack traces / database secrets)
  app.useGlobalFilters(new AllExceptionsFilter());

  // 5. Global Validation Pipe with strict whitelisting
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 6. Serve Doka Web Player App from public/ (no-cache for index.html to ensure live updates)
  app.useStaticAssets(join(__dirname, '..', 'public'), {
    setHeaders: (res: any, path: string) => {
      if (path.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  });

  // 7. Setup Swagger API Documentation
  const config = new DocumentBuilder()
    .setTitle('Doka Music API (Ad-Free Streaming Engine)')
    .setDescription(
      'Advanced music streaming API with direct YouTube Music stream extraction, playlist management, rate limiting, and security hardening.',
    )
    .setVersion('1.0')
    .addTag('YouTube Engine')
    .addTag('Playlists')
    .addTag('Tracks')
    .addTag('Listening History')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.log(`Doka Web Player & API listening on http://localhost:${port}`);
  logger.log(`Swagger Documentation available at http://localhost:${port}/api/docs`);
}
bootstrap();
