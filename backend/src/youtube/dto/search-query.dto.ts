import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class SearchQueryDto {
  @ApiProperty({
    description: 'Search keyword for songs, artists, or albums (max 100 characters)',
    example: 'A. R. Rahman',
  })
  @IsNotEmpty({ message: 'Search query cannot be empty' })
  @IsString({ message: 'Search query must be a string' })
  @MinLength(1, { message: 'Search query must be at least 1 character long' })
  @MaxLength(100, { message: 'Search query cannot exceed 100 characters' })
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    // Strip control characters and sanitize
    return value.trim().replace(/[\x00-\x1F\x7F]/g, '');
  })
  q: string;
}
