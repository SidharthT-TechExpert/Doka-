import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class ValidatePlaylistIdPipe implements PipeTransform<string, string> {
  // MongoDB 24-hex ObjectId OR YouTube playlist/mix identifier (10 to 60 characters)
  private readonly mongoIdRegex = /^[a-fA-F0-9]{24}$/;
  private readonly ytPlaylistRegex = /^[a-zA-Z0-9_-]{10,64}$/;

  transform(value: string): string {
    if (!value || typeof value !== 'string') {
      throw new BadRequestException('Playlist ID is required');
    }

    const trimmed = value.trim();

    if (!this.mongoIdRegex.test(trimmed) && !this.ytPlaylistRegex.test(trimmed)) {
      throw new BadRequestException(
        'Invalid playlist ID format. Must be a valid MongoDB ID or YouTube playlist identifier.',
      );
    }

    return trimmed;
  }
}
