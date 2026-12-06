import {
  Controller,
  Get,
  Head,
  Param,
  Post,
  Delete,
  Query,
  Body,
  Headers,
  Res,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiParam, ApiQuery, ApiConsumes } from '@nestjs/swagger';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { tmpdir } from 'os';
import { randomBytes } from 'crypto';
import type { Response } from 'express';
import { TracksService } from './tracks.service';

interface UploadedMediaFile {
  path?: string;
  buffer?: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

class UploadTrackDto {
  @IsNotEmpty({ message: 'Song title is required' })
  @IsString()
  @MaxLength(150)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  artist?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  album?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined || value === null ? undefined : Number(value)))
  @IsNumber()
  duration?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  playlistId?: string;
}

@ApiTags('Tracks')
@Controller('api/tracks')
export class TracksController {
  constructor(private readonly tracksService: TracksService) {}

  @Get('top')
  @ApiOperation({ summary: 'Get most played tracks from database' })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  async getTop(@Query('limit') limit?: number) {
    return this.tracksService.getTopPlayed(limit ? Number(limit) : 20);
  }

  @Get('uploaded')
  @ApiOperation({ summary: 'Get all user-uploaded tracks stored in MongoDB' })
  async getUploaded() {
    return this.tracksService.getUploadedTracks();
  }

  @Post('upload')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an audio or video song file with custom title into MongoDB GridFS' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: tmpdir(),
        filename: (_req, file, cb) => {
          const safeExt = extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10);
          cb(null, `doga_upload_${Date.now()}_${randomBytes(6).toString('hex')}${safeExt}`);
        },
      }),
      limits: { fileSize: 50 * 1024 * 1024 },
    }),
  )
  async uploadTrack(
    @UploadedFile() file: UploadedMediaFile,
    @Body() dto: UploadTrackDto,
  ) {
    if (!file) {
      throw new BadRequestException('Please select an audio or video file to upload.');
    }
    return this.tracksService.uploadTrack(file, dto);
  }

  @Get('media/:trackId')
  @SkipThrottle()
  @ApiOperation({ summary: 'Stream uploaded track media from MongoDB GridFS (supports HTTP Range 206 seeking)' })
  @ApiParam({ name: 'trackId', example: 'upload_a1b2c3d4e5f60708' })
  async streamMedia(
    @Param('trackId') trackId: string,
    @Headers('range') range: string | undefined,
    @Res() res: Response,
  ) {
    return this.tracksService.streamUploadedMedia(trackId, range, res, false);
  }

  @Head('media/:trackId')
  @SkipThrottle()
  async headMedia(
    @Param('trackId') trackId: string,
    @Headers('range') range: string | undefined,
    @Res() res: Response,
  ) {
    return this.tracksService.streamUploadedMedia(trackId, range, res, true);
  }

  @Delete('uploaded/:youtubeId')
  @ApiOperation({ summary: 'Delete an uploaded song and its media bytes from MongoDB' })
  @ApiParam({ name: 'youtubeId', example: 'upload_a1b2c3d4e5f60708' })
  async deleteUploaded(@Param('youtubeId') youtubeId: string) {
    return this.tracksService.deleteUploadedTrack(youtubeId);
  }

  @Get(':youtubeId')
  @ApiOperation({ summary: 'Get or cache track metadata by YouTube ID' })
  @ApiParam({ name: 'youtubeId', example: 'xYwCwdIbUmg' })
  async getTrack(@Param('youtubeId') youtubeId: string) {
    return this.tracksService.getOrCreateTrack(youtubeId);
  }

  @Post(':youtubeId/play')
  @ApiOperation({ summary: 'Record play count for a track' })
  @ApiParam({ name: 'youtubeId', example: 'xYwCwdIbUmg' })
  async recordPlay(@Param('youtubeId') youtubeId: string) {
    return this.tracksService.recordPlay(youtubeId);
  }
}
