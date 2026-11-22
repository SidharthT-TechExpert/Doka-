import { IsNotEmpty, IsString, MaxLength, Validate } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

@ValidatorConstraint({ name: 'isSafeYouTubeUrlOrId', async: false })
export class IsSafeYouTubeUrlOrId implements ValidatorConstraintInterface {
  validate(text: string, args: ValidationArguments) {
    if (!text || typeof text !== 'string') return false;

    const trimmed = text.trim();

    // 1. Direct YouTube Playlist / Mix / Video ID (alphanumeric with hyphens/underscores)
    const validIdPattern = /^[a-zA-Z0-9_-]{10,64}$/;
    if (validIdPattern.test(trimmed)) {
      return true;
    }

    // Direct Spotify URI (e.g. spotify:playlist:..., spotify:album:..., spotify:track:...)
    if (/^spotify:(playlist|album|track):[a-zA-Z0-9]+$/i.test(trimmed)) {
      return true;
    }

    // 2. URL validation: Must parse as valid URL and belong exclusively to YouTube / YouTube Music / Spotify
    try {
      const parsed = new URL(trimmed);

      // Enforce HTTPS or HTTP only
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return false;
      }

      const host = parsed.hostname.toLowerCase();

      // Block SSRF: Disallow localhost, loopback, private ranges, metadata IPs
      if (
        host === 'localhost' ||
        host.startsWith('127.') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        host.endsWith('.local') ||
        host.endsWith('.internal')
      ) {
        return false;
      }

      // Allowed YouTube & Spotify hosts
      const allowedHosts = [
        'youtube.com',
        'www.youtube.com',
        'music.youtube.com',
        'm.youtube.com',
        'youtu.be',
        'spotify.com',
        'open.spotify.com',
        'spotify.link',
      ];

      const isAllowed = allowedHosts.some(
        (allowed) => host === allowed || host.endsWith('.' + allowed),
      );

      return isAllowed;
    } catch {
      // If it has m/playlist or similar relative YouTube URLs
      if (trimmed.startsWith('m/playlist') || trimmed.startsWith('playlist?') || trimmed.startsWith('watch?')) {
        return true;
      }
      return false;
    }
  }

  defaultMessage(args: ValidationArguments) {
    return 'URL or ID must be a valid Spotify link (playlist, album, track) or YouTube, YouTube Music link (e.g. open.spotify.com, music.youtube.com, youtu.be).';
  }
}

export class PlaylistImportDto {
  @ApiProperty({
    description: 'YouTube playlist URL or Playlist ID (strictly sanitized & validated against SSRF)',
    example: 'https://music.youtube.com/watch?v=xYwCwdIbUmg&list=PLJaGUvJk-Zpg',
  })
  @IsNotEmpty({ message: 'Playlist URL or ID cannot be empty' })
  @IsString({ message: 'Playlist URL or ID must be a string' })
  @MaxLength(300, { message: 'Playlist URL cannot exceed 300 characters' })
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    return value.trim();
  })
  @Validate(IsSafeYouTubeUrlOrId)
  urlOrId: string;
}
