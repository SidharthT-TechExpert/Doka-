import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { buildCorsOptions } from './common/utils/cors.util';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // 1. Helmet HTTP Security Headers (Protects against XSS, clickjacking, MIME-sniffing)
  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows cross-origin media streaming & YouTube iframes
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allows authorized frontend origins to load audio stream tags while CORS gates API access
    }),
  );

  // 2. Request Payload Size Limit (Mitigates Denial of Service memory exhaustion)
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  // 3. Strict CORS Configuration (explicit allowlist + project previews, no wildcard *)
  app.enableCors(buildCorsOptions());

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

  // 6. Setup Swagger API Documentation (Pure REST API Server)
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
