import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { TracksService } from './tracks.service';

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
