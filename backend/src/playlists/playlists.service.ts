import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import axios from 'axios';
import { Playlist, PlaylistDocument } from './schemas/playlist.schema';
import { Track, TrackDocument } from '../tracks/schemas/track.schema';
import { TracksService } from '../tracks/tracks.service';
import { YoutubeService } from '../youtube/youtube.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class PlaylistsService {
  private readonly logger = new Logger(PlaylistsService.name);

  constructor(
    @InjectModel(Playlist.name) private playlistModel: Model<PlaylistDocument>,
    @InjectModel(Track.name) private trackModel: Model<TrackDocument>,
    private readonly tracksService: TracksService,
    private readonly youtubeService: YoutubeService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Import YouTube or Spotify playlist/track by link or ID, save tracks to MongoDB, and store playlist.
   */
  async importFromYouTube(urlOrId: string): Promise<PlaylistDocument> {
    if (urlOrId.includes('spotify.com') || urlOrId.toLowerCase().startsWith('spotify:')) {
      return this.importFromSpotify(urlOrId);
    }

    const data = await this.youtubeService.getPlaylist(urlOrId, true);

    // Upsert tracks to MongoDB
    const trackDocs = await this.tracksService.upsertMany(data.tracks);
    const trackIds = trackDocs.map((doc) => doc._id as Types.ObjectId);

    // Check if already imported
    let playlist = await this.playlistModel
      .findOne({ youtubePlaylistId: data.id })
      .exec();

    await this.redis.del('playlists:all');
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
   * Import Spotify playlist, album, or track by URL or URI, resolve songs on YouTube,
   * save to MongoDB, and store the playlist.
   */
  async importFromSpotify(urlOrId: string): Promise<PlaylistDocument> {
    this.logger.log(`Importing from Spotify: ${urlOrId}`);

    // 1. Detect type and entity ID
    let type: 'playlist' | 'album' | 'track' = 'playlist';
    let id = '';

    const spotifyUriMatch = urlOrId.match(/spotify:(playlist|album|track):([a-zA-Z0-9]+)/i);
    const spotifyUrlMatch = urlOrId.match(/open\.spotify\.com\/(playlist|album|track)\/([a-zA-Z0-9]+)/i);

    if (spotifyUriMatch) {
      type = spotifyUriMatch[1].toLowerCase() as any;
      id = spotifyUriMatch[2];
    } else if (spotifyUrlMatch) {
      type = spotifyUrlMatch[1].toLowerCase() as any;
      id = spotifyUrlMatch[2];
    } else {
      throw new BadRequestException('Invalid Spotify URL or URI');
    }

    // 2. Fetch public Spotify embed page
    const embedUrl = `https://open.spotify.com/embed/${type}/${id}`;
    let entity: any = null;

    try {
      const response = await axios.get(embedUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        timeout: 12000,
      });

      const html = response.data;
      const idx = typeof html === 'string' ? html.indexOf('__NEXT_DATA__') : -1;
      if (idx !== -1) {
        const start = html.indexOf('>', idx) + 1;
        const end = html.indexOf('</script>', start);
        const json = JSON.parse(html.slice(start, end));
        entity = json.props?.pageProps?.state?.data?.entity;
      }
    } catch (err: any) {
      this.logger.error(`Spotify fetch error: ${err.message}`);
      throw new BadRequestException(`Could not fetch Spotify ${type}: ${err.message}`);
    }

    if (!entity) {
      throw new NotFoundException(`Could not extract Spotify ${type} data for ID: ${id}`);
    }

    // 3. Extract metadata & raw tracks
    let title = entity.title || 'Spotify Playlist';
    let description =
      entity.attributes?.find((a: any) => a.key === 'episode_description')?.value ||
      entity.subtitle ||
      'Imported from Spotify';
    let coverUrl =
      entity.visualIdentity?.image?.[2]?.url ||
      entity.visualIdentity?.image?.[1]?.url ||
      entity.visualIdentity?.image?.[0]?.url ||
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500';

    let spotifyTracks: Array<{ title: string; artist: string; duration: number }> = [];

    if (type === 'track') {
      title = entity.title || 'Spotify Song';
      spotifyTracks = [
        {
          title: entity.title,
          artist: entity.subtitle || entity.artists?.[0]?.name || 'Spotify Artist',
          duration: Math.round((entity.duration || 180000) / 1000),
        },
      ];
    } else {
      const rawList = entity.trackList || [];
      spotifyTracks = rawList.map((t: any) => ({
        title: t.title,
        artist: t.subtitle || '',
        duration: Math.round((t.duration || 180000) / 1000),
      }));
    }

    if (spotifyTracks.length === 0) {
      throw new BadRequestException('No tracks found in the Spotify playlist');
    }

    // 4. Resolve tracks on YouTube in concurrent chunks (5 at a time)
    const resolvedTracks: Array<{
      id: string;
      title: string;
      artist: string;
      duration: number;
      durationFormatted: string;
      thumbnailUrl: string;
    }> = [];

    const CHUNK_SIZE = 5;
    for (let i = 0; i < spotifyTracks.length; i += CHUNK_SIZE) {
      const chunk = spotifyTracks.slice(i, i + CHUNK_SIZE);
      const chunkPromises = chunk.map(async (st) => {
        try {
          // Clean Spotify title and artist for accurate YouTube Music resolution
          const cleanTitle = st.title
            .replace(/\([^)]*feat[^)]*\)/gi, '')
            .replace(/\[[^\]]*feat[^\]]*\]/gi, '')
            .replace(/\([^)]*from[^)]*\)/gi, '')
            .replace(/\[[^\]]*from[^\]]*\]/gi, '')
            .replace(/- Remastered.*$/i, '')
            .trim();
          const primaryArtist = (st.artist || '').split(/[,&]/)[0].trim();
          const query = `${cleanTitle} ${primaryArtist}`.trim();

          const searchResults = await this.youtubeService.search(query);
          if (searchResults && searchResults.length > 0) {
            // Find closest matching result
            const cleanLower = cleanTitle.toLowerCase();
            const best =
              searchResults.find((r) => {
                const rTitle = r.title.toLowerCase();
                return (
                  rTitle.includes(cleanLower) ||
                  cleanLower.includes(rTitle.slice(0, 10))
                );
              }) || searchResults[0];

            return {
              id: best.id,
              title: st.title || best.title,
              artist: st.artist || best.artist,
              duration: best.duration || st.duration,
              durationFormatted: best.durationFormatted || '3:30',
              thumbnailUrl: best.thumbnailUrl || `https://i.ytimg.com/vi/${best.id}/hqdefault.jpg`,
            };
          }
        } catch (e: any) {
          this.logger.warn(`Failed to resolve YouTube track for "${st.title}": ${e.message}`);
        }
        return null;
      });

      const chunkResults = await Promise.all(chunkPromises);
      for (const res of chunkResults) {
        if (res) resolvedTracks.push(res);
      }
    }

    if (resolvedTracks.length === 0) {
      throw new BadRequestException('Could not resolve audio tracks for this Spotify playlist');
    }

    // 5. Upsert tracks to MongoDB
    const trackDocs = await this.tracksService.upsertMany(resolvedTracks);
    const trackIds = trackDocs.map((doc) => doc._id as Types.ObjectId);

    const spotifyPlaylistId = `spotify:${type}:${id}`;

    // 6. Check if already imported
    let playlist = await this.playlistModel
      .findOne({ youtubePlaylistId: spotifyPlaylistId })
      .exec();

    await this.redis.del('playlists:all');
    if (playlist) {
      playlist.title = title;
      playlist.description = description;
      playlist.coverUrl = coverUrl;
      playlist.tracks = trackIds;
      playlist.trackCount = trackIds.length;
      return playlist.save();
    }

    playlist = await this.playlistModel.create({
      title,
      description,
      coverUrl,
      youtubePlaylistId: spotifyPlaylistId,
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
    const cacheKey = 'playlists:all';
    const cached = await this.redis.get<PlaylistDocument[]>(cacheKey);
    if (cached) return cached;

    const playlists = await this.playlistModel
      .find()
      .populate({ path: 'tracks', model: 'Track' })
      .sort({ updatedAt: -1 })
      .exec();

    await this.redis.set(cacheKey, playlists, 300); // 5 mins
    return playlists;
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
    await this.redis.del('playlists:all');
    return this.playlistModel.create({
      title,
      description,
      coverUrl: coverUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500',
      tracks: [],
      trackCount: 0,
    });
  }

  /**
   * Add track to playlist (Atomic & Resilient)
   */
  async addTrack(
    playlistId: string,
    youtubeId: string,
    details?: { title?: string; artist?: string; duration?: number; thumbnailUrl?: string },
  ): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    const track = await this.tracksService.getOrCreateTrack(youtubeId, details);
    const trackId = track._id as Types.ObjectId;

    // Atomic $addToSet directly on MongoDB ensures zero document corruption
    await this.playlistModel.updateOne(
      { _id: playlist._id },
      { $addToSet: { tracks: trackId } },
    );

    // Update trackCount and set coverUrl if not yet set
    const updated = await this.playlistModel.findById(playlist._id).exec();
    if (updated) {
      updated.trackCount = updated.tracks.length;
      if (!updated.coverUrl && track.thumbnailUrl) {
        updated.coverUrl = track.thumbnailUrl;
      }
      await updated.save();
    }

    await this.redis.del('playlists:all');
    return this.getById(playlist._id.toString());
  }

  /**
   * Remove track from playlist (Atomic & Resilient)
   */
  async removeTrack(playlistId: string, trackIdOrYtId: string): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    let targetMongoId: Types.ObjectId | null = null;

    if (Types.ObjectId.isValid(trackIdOrYtId)) {
      targetMongoId = new Types.ObjectId(trackIdOrYtId);
    } else {
      const track = await this.tracksService.getOrCreateTrack(trackIdOrYtId);
      if (track) {
        targetMongoId = track._id as Types.ObjectId;
      }
    }

    if (targetMongoId) {
      await this.playlistModel.updateOne(
        { _id: playlist._id },
        { $pull: { tracks: targetMongoId } },
      );
      const updated = await this.playlistModel.findById(playlist._id).exec();
      if (updated) {
        updated.trackCount = updated.tracks.length;
        await updated.save();
      }
      await this.redis.del('playlists:all');
    }

    return this.getById(playlist._id.toString());
  }

  /**
   * Reorder tracks in a playlist
   */
  async reorderTracks(playlistId: string, trackIds: string[]): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    if (!Array.isArray(trackIds) || trackIds.length === 0) {
      return playlist;
    }

    const orderedObjectIds: Types.ObjectId[] = [];
    for (const tid of trackIds) {
      if (Types.ObjectId.isValid(tid)) {
        orderedObjectIds.push(new Types.ObjectId(tid));
      } else {
        const trk = await this.tracksService.getOrCreateTrack(tid);
        if (trk) {
          orderedObjectIds.push(trk._id as Types.ObjectId);
        }
      }
    }

    await this.playlistModel.updateOne(
      { _id: playlist._id },
      { $set: { tracks: orderedObjectIds, trackCount: orderedObjectIds.length } },
    );

    await this.redis.del('playlists:all');
    return this.getById(playlist._id.toString());
  }

  /**
   * Toggle playlist favorite
   */
  async toggleFavorite(playlistId: string): Promise<PlaylistDocument> {
    const playlist = await this.getById(playlistId);
    playlist.isFavorite = !playlist.isFavorite;
    await this.redis.del('playlists:all');
    return playlist.save();
  }

  /**
   * Delete playlist by Mongo ObjectId or YouTube Playlist ID and purge all associated caches
   */
  async deletePlaylist(idOrYtId: string): Promise<{ success: boolean; message: string }> {
    let result: PlaylistDocument | null = null;
    if (Types.ObjectId.isValid(idOrYtId)) {
      result = await this.playlistModel.findByIdAndDelete(idOrYtId).exec();
    }
    if (!result) {
      result = await this.playlistModel.findOneAndDelete({ youtubePlaylistId: idOrYtId }).exec();
    }
    if (!result) {
      throw new NotFoundException(`Playlist not found: ${idOrYtId}`);
    }

    const trackObjectIds = result.tracks || [];
    if (trackObjectIds.length > 0) {
      const trackDocs = await this.trackModel
        .find({ _id: { $in: trackObjectIds } })
        .select('youtubeId')
        .exec();
      const youtubeIds = trackDocs.map((t) => t.youtubeId).filter(Boolean);
      await this.tracksService.clearCachesForYoutubeIds(youtubeIds);
    }

    await Promise.all([
      this.redis.del('playlists:all'),
      this.redis.del(`playlist:${idOrYtId}`),
      this.redis.del(`playlist:${result._id.toString()}`),
      result.youtubePlaylistId ? this.redis.del(`playlist:${result.youtubePlaylistId}`) : Promise.resolve(),
      this.redis.delByPattern('playlist:*'),
    ]);

    this.logger.log(`Playlist and caches deleted: ${idOrYtId}`);
    return { success: true, message: 'Playlist deleted successfully' };
  }
}
