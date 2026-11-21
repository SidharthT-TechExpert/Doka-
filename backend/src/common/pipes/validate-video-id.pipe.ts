import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class ValidateVideoIdPipe implements PipeTransform<string, string> {
  // YouTube video IDs are strictly 11 characters alphanumeric, hyphens, and underscores
  private readonly videoIdRegex = /^[a-zA-Z0-9_-]{11}$/;

  transform(value: string): string {
    if (!value || typeof value !== 'string') {
      throw new BadRequestException('Video ID is required');
    }

    const trimmed = value.trim();

    if (!this.videoIdRegex.test(trimmed)) {
      throw new BadRequestException(
        'Invalid video ID format. Must be an 11-character YouTube video identifier.',
      );
    }

    return trimmed;
  }
}
