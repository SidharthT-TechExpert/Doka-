import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Track, TrackDocument } from './schemas/track.schema';
import { YoutubeService } from '../youtube/youtube.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class TracksService {
  private readonly logger = new Logger(TracksService.name);

  constructor(
    @InjectModel(Track.name) private trackModel: Model<TrackDocument>,
    private readonly youtubeService: YoutubeService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Fetch official track title, artist, and cover art using YouTube's oEmbed endpoint.
   */
  async fetchRealMetadata(youtubeId: string): Promise<{ title: string; artist: string; thumbnailUrl: string }> {
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${youtubeId}&format=json`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data: any = await res.json();
        let title = (data.title || '').trim();
        let artist = (data.author_name || '').trim();
        if (title) {
          return {
            title,
            artist: artist || 'YouTube Artist',
            thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
          };
        }
      }
    } catch {}

    return {
      title: 'YouTube Track',
      artist: 'YouTube Artist',
      thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    };
  }

  /**
   * Find a track by youtubeId, or fetch and upsert from YouTube if not yet in MongoDB.
   */
  async getOrCreateTrack(
    youtubeId: string,
    details?: { title?: string; artist?: string; duration?: number; thumbnailUrl?: string },
  ): Promise<TrackDocument> {
    let track = await this.trackModel.findOne({ youtubeId }).exec();
    if (track) {
      const isPlaceholder = !track.title || track.title.startsWith('Track ') || track.artist === 'Various Artists';
      if (isPlaceholder) {
        if (details?.title && !details.title.startsWith('Track ')) {
          track.title = details.title;
          if (details.artist) track.artist = details.artist;
          if (details.duration) track.duration = details.duration;
          if (details.thumbnailUrl) track.thumbnailUrl = details.thumbnailUrl;
          await track.save();
        } else {
          const meta = await this.fetchRealMetadata(youtubeId);
          if (meta.title && meta.title !== 'YouTube Track') {
            track.title = meta.title;
            track.artist = meta.artist;
            track.thumbnailUrl = meta.thumbnailUrl;
            await track.save();
          }
        }
      }
      return track;
    }

    // New track: resolve real title and artist
    let title = details?.title;
    let artist = details?.artist;
    let thumbnailUrl = details?.thumbnailUrl;
    let duration = details?.duration || 0;

    if (!title || title.startsWith('Track ') || !artist || artist === 'Various Artists') {
      const meta = await this.fetchRealMetadata(youtubeId);
      if (meta.title && meta.title !== 'YouTube Track') {
        title = meta.title;
        artist = meta.artist;
        if (!thumbnailUrl) thumbnailUrl = meta.thumbnailUrl;
      }
    }

    if (!title) title = 'YouTube Track';
    if (!artist) artist = 'YouTube Artist';
    if (!thumbnailUrl) thumbnailUrl = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
    if (!duration) duration = 210;

    let cachedAudioUrl: string | undefined;
    let audioUrlExpiresAt: Date | undefined;
    try {
      const streamInfo = await this.youtubeService.getAudioStream(youtubeId, duration);
      if (streamInfo?.duration) duration = streamInfo.duration;
      cachedAudioUrl = streamInfo?.url;
      audioUrlExpiresAt = streamInfo?.expiresAt;
    } catch (err: any) {
      this.logger.warn(`Could not get stream info for track ${youtubeId}: ${err.message}`);
    }

    track = await this.trackModel.create({
      youtubeId,
      title,
      artist,
      duration,
      durationFormatted: `${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, '0')}`,
      thumbnailUrl,
      cachedAudioUrl,
      audioUrlExpiresAt,
    });
    return track;
  }

  /**
   * Batch upsert tracks from an imported playlist, refreshing metadata and clearing stale stream caches.
   */
  async upsertMany(tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album?: string;
    duration: number;
    durationFormatted: string;
    thumbnailUrl: string;
  }>): Promise<TrackDocument[]> {
    const documents: TrackDocument[] = [];
    for (const t of tracks) {
      const doc = await this.trackModel.findOneAndUpdate(
        { youtubeId: t.id },
        {
          $set: {
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: t.duration,
            durationFormatted: t.durationFormatted,
            thumbnailUrl: t.thumbnailUrl,
          },
          $unset: {
            cachedAudioUrl: '',
            audioUrlExpiresAt: '',
          },
        },
        { upsert: true, new: true },
      ).exec();
      await Promise.all([
        this.redis.del(`stream:${t.id}`),
        this.redis.del(`stream:v2:${t.id}`),
      ]);
      documents.push(doc);
    }
    return documents;
  }

  /**
   * Clear cached stream/lyrics entries for a list of YouTube IDs (e.g. when deleting a playlist).
   */
  async clearCachesForYoutubeIds(youtubeIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(youtubeIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    await this.trackModel.updateMany(
      { youtubeId: { $in: uniqueIds } },
      { $unset: { cachedAudioUrl: '', audioUrlExpiresAt: '' } },
    ).exec();

    await Promise.all(
      uniqueIds.flatMap((ytId) => [
        this.redis.del(`stream:${ytId}`),
        this.redis.del(`stream:v2:${ytId}`),
        this.redis.del(`lyrics:${ytId}`),
      ]),
    );
  }

  /**
   * Record a song play and increment its counter.
   */
  async recordPlay(youtubeId: string): Promise<TrackDocument | null> {
    return this.trackModel.findOneAndUpdate(
      { youtubeId },
      { $inc: { playCount: 1 } },
      { new: true },
    ).exec();
  }

  /**
   * Get top trending / most played songs stored in database (real-time, no Redis caching)
   */
  async getTopPlayed(limit: number = 20): Promise<TrackDocument[]> {
    const tracks = await this.trackModel
      .find()
      .sort({ playCount: -1 })
      .limit(limit)
      .exec();

    // Auto-heal any legacy tracks with placeholder names immediately so user never sees Track <id>
    for (const t of tracks) {
      if (t.youtubeId && (!t.title || t.title.startsWith('Track ') || t.artist === 'Various Artists')) {
        try {
          const meta = await this.fetchRealMetadata(t.youtubeId);
          if (meta.title && meta.title !== 'YouTube Track') {
            t.title = meta.title;
            t.artist = meta.artist;
            t.thumbnailUrl = meta.thumbnailUrl;
            await this.trackModel.updateOne(
              { _id: t._id },
              { $set: { title: meta.title, artist: meta.artist, thumbnailUrl: meta.thumbnailUrl } }
            );
          }
        } catch {}
      }
    }

    return tracks;
  }
}
