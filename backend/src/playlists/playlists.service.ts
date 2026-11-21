import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Playlist, PlaylistDocument } from './schemas/playlist.schema';
import { TracksService } from '../tracks/tracks.service';
import { YoutubeService } from '../youtube/youtube.service';

@Injectable()
export class PlaylistsService {
  private readonly logger = new Logger(PlaylistsService.name);

  constructor(
    @InjectModel(Playlist.name) private playlistModel: Model<PlaylistDocument>,
    private readonly tracksService: TracksService,
    private readonly youtubeService: YoutubeService,
  ) {}

  /**
   * Import YouTube playlist by link or ID, save tracks to MongoDB, and store playlist.
   */
  async importFromYouTube(urlOrId: string): Promise<PlaylistDocument> {
    const data = await this.youtubeService.getPlaylist(urlOrId);

    // Upsert tracks to MongoDB
    const trackDocs = await this.tracksService.upsertMany(data.tracks);
    const trackIds = trackDocs.map((doc) => doc._id as Types.ObjectId);

    // Check if already imported
    let playlist = await this.playlistModel
      .findOne({ youtubePlaylistId: data.id })
      .exec();

    if (playlist) {
      playlist.title = data.title;
      playlist.description = data.description;
      playlist.coverUrl = data.coverUrl;
      playlist.tracks = trackIds;
      playlist.trackCount = trackIds.length;
      return playlist.save();
    }

    playlist = await this.playlistModel.create({
      title: data.title,
      description: data.description,
      coverUrl: data.coverUrl,
      youtubePlaylistId: data.id,
      tracks: trackIds,
      trackCount: trackIds.length,
      isFavorite: false,
    });

    return playlist;
  }

  /**
   * List all playlists
   */
  async getAll(): Promise<PlaylistDocument[]> {
    return this.playlistModel
      .find()
      .populate({ path: 'tracks', model: 'Track' })
      .sort({ updatedAt: -1 })
      .exec();
  }

  /**
   * Get single playlist by Mongo ObjectId or YouTube Playlist ID
   */
  async getById(idOrYtId: string): Promise<PlaylistDocument> {
    let playlist: PlaylistDocument | null = null;
    if (Types.ObjectId.isValid(idOrYtId)) {
      playlist = await this.playlistModel
        .findById(idOrYtId)
        .populate({ path: 'tracks', model: 'Track' })
        .exec();
    }
    if (!playlist) {
      playlist = await this.playlistModel
        .findOne({ youtubePlaylistId: idOrYtId })
        .populate({ path: 'tracks', model: 'Track' })
        .exec();
    }
    if (!playlist) {
      throw new NotFoundException(`Playlist not found: ${idOrYtId}`);
    }
    return playlist;
  }

  /**
   * Create custom playlist
   */
  async createCustom(title: string, description: string = '', coverUrl: string = ''): Promise<PlaylistDocument> {
    return this.playlistModel.create({
      title,
      description,
      coverUrl: coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
      tracks: [],
      trackCount: 0,
    });
  }

  /**
   * Add track to playlist
   */
  async addTrack(playlistId: string, youtubeId: string): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    const track = await this.tracksService.getOrCreateTrack(youtubeId);

    const trackId = track._id as Types.ObjectId;
    const exists = (playlist.tracks as Types.ObjectId[]).some(
      (id) => id.toString() === trackId.toString(),
    );

    if (!exists) {
      (playlist.tracks as Types.ObjectId[]).push(trackId);
      playlist.trackCount = playlist.tracks.length;
      await playlist.save();
    }

    return this.getById(playlistId);
  }

  /**
   * Toggle playlist favorite
   */
  async toggleFavorite(playlistId: string): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    playlist.isFavorite = !playlist.isFavorite;
    return playlist.save();
  }

  /**
   * Delete playlist by Mongo ObjectId or YouTube Playlist ID
   */
  async deletePlaylist(idOrYtId: string): Promise<{ success: boolean; message: string }> {
    let result = null;
    if (Types.ObjectId.isValid(idOrYtId)) {
      result = await this.playlistModel.findByIdAndDelete(idOrYtId).exec();
    }
    if (!result) {
      result = await this.playlistModel.findOneAndDelete({ youtubePlaylistId: idOrYtId }).exec();
    }
    if (!result) {
      throw new NotFoundException(`Playlist not found: ${idOrYtId}`);
    }
    this.logger.log(`Playlist deleted: ${idOrYtId}`);
    return { success: true, message: 'Playlist deleted successfully' };
  }
}
