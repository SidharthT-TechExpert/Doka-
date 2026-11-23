import { Controller, Get, Post, Put, Patch, Delete, Body, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PlaylistsService } from './playlists.service';
import { PlaylistImportDto } from '../youtube/dto/playlist-import.dto';
import { ValidatePlaylistIdPipe } from '../common/pipes/validate-playlist-id.pipe';
import { ValidateVideoIdPipe } from '../common/pipes/validate-video-id.pipe';
import { IsNotEmpty, IsString, MaxLength, IsOptional, IsArray } from 'class-validator';

class CreatePlaylistDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  coverUrl?: string;
}

class AddTrackDto {
  @IsNotEmpty()
  @IsString()
  youtubeId: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  artist?: string;

  @IsOptional()
  duration?: number;

  @IsOptional()
  @IsString()
  thumbnailUrl?: string;
}

class ReorderPlaylistDto {
  @IsNotEmpty()
  @IsArray()
  trackIds: string[];
}

@ApiTags('Playlists')
@Controller('api/playlists')
export class PlaylistsController {
  constructor(private readonly playlistsService: PlaylistsService) {}

  @Post('import')
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 imports per minute max per IP
  @ApiOperation({ summary: 'Import YouTube Playlist directly into MongoDB library with throttling & SSRF checks' })
  async importPlaylist(@Body() dto: PlaylistImportDto) {
    return this.playlistsService.importFromYouTube(dto.urlOrId);
  }

  @Get()
  @ApiOperation({ summary: 'Get all user and imported playlists' })
  async getAll() {
    return this.playlistsService.getAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific playlist by Mongo ID or YouTube Playlist ID' })
  @ApiParam({ name: 'id', example: 'PLJaGUvJk-Zpg' })
  async getOne(@Param('id', ValidatePlaylistIdPipe) id: string) {
    return this.playlistsService.getById(id);
  }

  @Post()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a new custom playlist' })
  async create(@Body() dto: CreatePlaylistDto) {
    return this.playlistsService.createCustom(dto.title, dto.description, dto.coverUrl);
  }

  @Post(':id/tracks')
  @ApiOperation({ summary: 'Add a track to a playlist' })
  @ApiParam({ name: 'id' })
  async addTrack(
    @Param('id', ValidatePlaylistIdPipe) id: string,
    @Body() dto: AddTrackDto,
  ) {
    return this.playlistsService.addTrack(id, dto.youtubeId, {
      title: dto.title,
      artist: dto.artist,
      duration: dto.duration,
      thumbnailUrl: dto.thumbnailUrl,
    });
  }

  @Put(':id/reorder')
  @ApiOperation({ summary: 'Reorder tracks in a playlist' })
  @ApiParam({ name: 'id' })
  async reorderTracks(
    @Param('id', ValidatePlaylistIdPipe) id: string,
    @Body() dto: ReorderPlaylistDto,
  ) {
    return this.playlistsService.reorderTracks(id, dto.trackIds);
  }

  @Delete(':id/tracks/:trackId')
  @ApiOperation({ summary: 'Remove a track from a playlist' })
  @ApiParam({ name: 'id' })
  @ApiParam({ name: 'trackId' })
  async removeTrack(
    @Param('id', ValidatePlaylistIdPipe) id: string,
    @Param('trackId') trackId: string,
  ) {
    return this.playlistsService.removeTrack(id, trackId);
  }

  @Patch(':id/favorite')
  @ApiOperation({ summary: 'Toggle like/favorite on a playlist' })
  @ApiParam({ name: 'id' })
  async toggleFavorite(@Param('id', ValidatePlaylistIdPipe) id: string) {
    return this.playlistsService.toggleFavorite(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a playlist by Mongo ID or YouTube Playlist ID' })
  @ApiParam({ name: 'id' })
  async delete(@Param('id', ValidatePlaylistIdPipe) id: string) {
    return this.playlistsService.deletePlaylist(id);
  }
}
