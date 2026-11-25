import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { Request, Response } from 'express';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://doga.sidhartht.online',
  'https://dokapi.sidhartht.online',
];

const PROJECT_VERCEL_PREVIEW_REGEX =
  /^https:\/\/doka-mobile(?:-[a-z0-9-]+)?-sidhartht-techexperts-projects\.vercel\.app$/i;

const LOCAL_DEV_ORIGIN_REGEX = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, '');

export function getAllowedOrigins(): Set<string> {
  const envOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map(normalizeOrigin)
    .filter((entry) => Boolean(entry) && entry !== '*');

  return new Set<string>([
    ...DEFAULT_ALLOWED_ORIGINS.map(normalizeOrigin),
    ...envOrigins,
  ]);
}

export function isAllowedCorsOrigin(origin?: string): boolean {
  // Native mobile clients (APK/iOS), curl, and server healthchecks omit Origin
  if (!origin) return true;

  const normalized = normalizeOrigin(origin);
  if (getAllowedOrigins().has(normalized)) {
    return true;
  }

  if (PROJECT_VERCEL_PREVIEW_REGEX.test(normalized)) {
    return true;
  }

  if (process.env.NODE_ENV !== 'production' && LOCAL_DEV_ORIGIN_REGEX.test(normalized)) {
    return true;
  }

  return false;
}

export function buildCorsOptions(): CorsOptions {
  return {
    origin: (origin, callback) => {
      callback(null, isAllowedCorsOrigin(origin));
    },
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Range', 'Accept', 'Origin', 'X-Requested-With'],
    exposedHeaders: ['Content-Range', 'Content-Length', 'Accept-Ranges'],
    credentials: true,
    optionsSuccessStatus: 204,
  };
}

export function applyProxyCorsHeaders(req: Request, res: Response): void {
  const rawOrigin = req.headers.origin;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  if (origin && isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', normalizeOrigin(origin));
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
}
