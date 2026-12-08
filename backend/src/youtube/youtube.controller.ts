import { Controller, Get, Post, Body, Param, Query, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { YoutubeService } from './youtube.service';
import { SearchQueryDto } from './dto/search-query.dto';
import { PlaylistImportDto } from './dto/playlist-import.dto';
import { ValidateVideoIdPipe } from '../common/pipes/validate-video-id.pipe';
import { ValidatePlaylistIdPipe } from '../common/pipes/validate-playlist-id.pipe';
import { Request, Response } from 'express';

@ApiTags('YouTube Engine')
@Controller('api/youtube')
export class YoutubeController {
  constructor(private readonly youtubeService: YoutubeService) {}

  @Get('search')
  @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 search requests per minute per IP
  @ApiOperation({ summary: 'Search songs on YouTube Music with rate limiting & sanitization' })
  @ApiQuery({ name: 'q', required: true, example: 'A. R. Rahman' })
  async search(@Query() query: SearchQueryDto) {
    return this.youtubeService.search(query.q);
  }

  @Get('stream/:videoId')
  @ApiOperation({ summary: 'Get direct ad-free audio stream URL for a track' })
  @ApiParam({ name: 'videoId', example: 'xYwCwdIbUmg' })
  @ApiQuery({ name: 'd', required: false, description: 'Expected track duration in seconds for strict match validation', example: '210' })
  async getStream(
    @Param('videoId', ValidateVideoIdPipe) videoId: string,
    @Query('d') duration?: string,
  ) {
    const targetDuration = duration ? parseInt(duration, 10) : undefined;
    return this.youtubeService.getAudioStream(videoId, isNaN(targetDuration!) ? undefined : targetDuration);
  }

  @Get('proxy/:videoId')
  @SkipThrottle()
  @ApiOperation({ summary: 'Stream audio via backend proxy with HTTP Range request support' })
  @ApiParam({ name: 'videoId', example: 'xYwCwdIbUmg' })
  @ApiQuery({ name: 'd', required: false, description: 'Expected track duration in seconds' })
  async proxyStream(
    @Param('videoId', ValidateVideoIdPipe) videoId: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('d') duration?: string,
  ) {
    const targetDuration = duration ? parseInt(duration, 10) : undefined;
    return this.youtubeService.proxyAudioStream(
      videoId,
      req,
      res,
      isNaN(targetDuration!) ? undefined : targetDuration,
    );
  }

  @Get('playlist/:playlistId')
  @ApiOperation({ summary: 'Fetch and parse a YouTube playlist by ID' })
  @ApiParam({ name: 'playlistId', example: 'PLJaGUvJk-Zpg' })
  async getPlaylist(@Param('playlistId', ValidatePlaylistIdPipe) playlistId: string) {
    return this.youtubeService.getPlaylist(playlistId);
  }

  @Post('playlist/import')
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 imports per minute per IP
  @ApiOperation({ summary: 'Import playlist from a YouTube or YouTube Music URL or ID with SSRF validation' })
  async importPlaylist(@Body() dto: PlaylistImportDto) {
    return this.youtubeService.getPlaylist(dto.urlOrId);
  }

  @Get('lyrics/:videoId')
  @ApiOperation({ summary: 'Fetch lyrics for a track' })
  @ApiParam({ name: 'videoId', example: 'xYwCwdIbUmg' })
  async getLyrics(@Param('videoId', ValidateVideoIdPipe) videoId: string) {
    return this.youtubeService.getLyrics(videoId);
  }

  @Get('cover/:videoId')
  @ApiOperation({ summary: 'Fetch official high-resolution album cover for a track' })
  @ApiParam({ name: 'videoId', example: 'orfnBcxKvX8' })
  async getCover(@Param('videoId', ValidateVideoIdPipe) videoId: string) {
    return this.youtubeService.getCover(videoId);
  }
}
