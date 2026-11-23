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
   * Find a track by youtubeId, or fetch and upsert from YouTube if not yet in MongoDB.
   */
  async getOrCreateTrack(
    youtubeId: string,
    details?: { title?: string; artist?: string; duration?: number; thumbnailUrl?: string },
  ): Promise<TrackDocument> {
    let track = await this.trackModel.findOne({ youtubeId }).exec();
    if (track) {
      if (details?.title && (track.title === 'Track ' + youtubeId || track.artist === 'Various Artists')) {
        track.title = details.title;
        if (details.artist) track.artist = details.artist;
        if (details.duration) track.duration = details.duration;
        if (details.thumbnailUrl) track.thumbnailUrl = details.thumbnailUrl;
        await track.save();
      }
      return track;
    }

    // If client supplied details, create immediately without depending on external YouTube audio stream resolution
    if (details?.title) {
      const dur = details.duration || 0;
      track = await this.trackModel.create({
        youtubeId,
        title: details.title,
        artist: details.artist || 'Various Artists',
        duration: dur,
        durationFormatted: dur > 0 ? `${Math.floor(dur / 60)}:${(dur % 60).toString().padStart(2, '0')}` : '3:30',
        thumbnailUrl: details.thumbnailUrl || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      });
      return track;
    }

    // Fetch from YouTube Engine
    try {
      const streamInfo = await this.youtubeService.getAudioStream(youtubeId, details?.duration);
      track = await this.trackModel.create({
        youtubeId,
        title: 'Track ' + youtubeId,
        artist: 'Various Artists',
        duration: streamInfo.duration,
        durationFormatted: `${Math.floor(streamInfo.duration / 60)}:${(streamInfo.duration % 60).toString().padStart(2, '0')}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
        cachedAudioUrl: streamInfo.url,
        audioUrlExpiresAt: streamInfo.expiresAt,
      });
      return track;
    } catch (err: any) {
      this.logger.warn(`Could not get stream info for track ${youtubeId}, creating with default metadata: ${err.message}`);
      track = await this.trackModel.create({
        youtubeId,
        title: 'Track ' + youtubeId,
        artist: 'Various Artists',
        duration: 210,
        durationFormatted: '3:30',
        thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      });
      return track;
    }
  }

  /**
   * Batch upsert tracks from an imported playlist.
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
          $setOnInsert: {
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: t.duration,
            durationFormatted: t.durationFormatted,
            thumbnailUrl: t.thumbnailUrl,
          },
        },
        { upsert: true, new: true },
      ).exec();
      documents.push(doc);
    }
    return documents;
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
   * Get top trending / most played songs stored in database
   */
  async getTopPlayed(limit: number = 20): Promise<TrackDocument[]> {
    const cacheKey = `top:tracks:${limit}`;
    const cached = await this.redis.get<TrackDocument[]>(cacheKey);
    if (cached) return cached;

    const tracks = await this.trackModel
      .find()
      .sort({ playCount: -1 })
      .limit(limit)
      .exec();

    await this.redis.set(cacheKey, tracks, 60); // Cache for 60s
    return tracks;
  }
}
