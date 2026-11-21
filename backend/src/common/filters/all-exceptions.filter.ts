import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('SecurityExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred';
    let errorType = 'InternalServerError';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        message = (res as any).message || (res as any).error || message;
        errorType = (res as any).error || errorType;
      }
    } else if (exception instanceof Error) {
      // Don't leak raw database/runtime errors to clients
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}: ${exception.message}`,
        exception.stack,
      );

      // Handle MongoDB specific errors safely
      if (exception.name === 'CastError' || exception.name === 'BSONError') {
        status = HttpStatus.BAD_REQUEST;
        message = 'Invalid entity identifier supplied';
        errorType = 'BadRequest';
      } else if ((exception as any).code === 11000) {
        status = HttpStatus.CONFLICT;
        message = 'A resource with this identifier already exists';
        errorType = 'Conflict';
      } else {
        message = 'Internal server error processing request';
      }
    }

    response.status(status).json({
      statusCode: status,
      error: errorType,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
