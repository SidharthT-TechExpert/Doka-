import { Injectable, NestMiddleware, BadRequestException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class SecuritySanitizerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    try {
      // 1. Sanitize Query Parameters
      if (req.query && typeof req.query === 'object') {
        req.query = this.sanitizeObject(req.query);
      }

      // 2. Sanitize Request Body
      if (req.body && typeof req.body === 'object') {
        req.body = this.sanitizeObject(req.body);
      }

      // 3. Sanitize Request Params
      if (req.params && typeof req.params === 'object') {
        req.params = this.sanitizeObject(req.params);
      }

      next();
    } catch (err: any) {
      throw new BadRequestException(err.message || 'Malformed or dangerous input detected');
    }
  }

  /**
   * Recursively sanitize object:
   * - Blocks MongoDB operator injection (keys starting with $)
   * - Blocks dot notation object traversal (keys containing .)
   * - Strips malicious script / XSS tags
   * - Blocks classic SQL injection tokens
   */
  private sanitizeObject(obj: any): any {
    if (obj === null || obj === undefined) return obj;

    if (Array.isArray(obj)) {
      return obj.map((item) => this.sanitizeObject(item));
    }

    if (typeof obj === 'object') {
      const sanitized: Record<string, any> = {};
      for (const key of Object.keys(obj)) {
        // Prevent NoSQL Injection: Reject keys with '$' or '.'
        if (key.startsWith('$') || key.includes('.')) {
          throw new BadRequestException(`Dangerous query key rejected: "${key}"`);
        }
        sanitized[key] = this.sanitizeObject(obj[key]);
      }
      return sanitized;
    }

    if (typeof obj === 'string') {
      return this.sanitizeString(obj);
    }

    return obj;
  }

  private sanitizeString(val: string): string {
    let str = val;

    // Reject extremely large individual strings (prevents memory buffer attacks)
    if (str.length > 5000) {
      str = str.substring(0, 5000);
    }

    // Strip HTML/Script tags to prevent Stored & Reflected XSS
    str = str.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    str = str.replace(/<[^>]+>/g, '');

    // Neutralize dangerous javascript: protocol
    str = str.replace(/javascript\s*:/gi, '');

    // Neutralize classic SQL injection vectors
    // e.g. UNION SELECT, DROP TABLE, OR '1'='1
    const sqlInjectionPatterns = [
      /(\b(UNION(\s+ALL)?|SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|EXEC|EXECUTE)\b.*\b(FROM|INTO|TABLE|DATABASE)\b)/gi,
      /(;\s*(DROP|DELETE|TRUNCATE|ALTER)\s+TABLE)/gi,
      /('|\")\s*(OR|AND)\s+('|\")?1('|\")?\s*=\s*('|\")?1/gi,
      /--\s*$/g,
    ];

    for (const pattern of sqlInjectionPatterns) {
      str = str.replace(pattern, '');
    }

    return str;
  }
}
