import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Track, TrackDocument } from './schemas/track.schema';
import { YoutubeService } from '../youtube/youtube.service';

@Injectable()
export class TracksService {
  private readonly logger = new Logger(TracksService.name);

  constructor(
    @InjectModel(Track.name) private trackModel: Model<TrackDocument>,
    private readonly youtubeService: YoutubeService,
  ) {}

  /**
   * Find a track by youtubeId, or fetch and upsert from YouTube if not yet in MongoDB.
   */
  async getOrCreateTrack(youtubeId: string): Promise<TrackDocument> {
    let track = await this.trackModel.findOne({ youtubeId }).exec();
    if (track) {
      return track;
    }

    // Fetch from YouTube Engine
    try {
      const streamInfo = await this.youtubeService.getAudioStream(youtubeId);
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
      this.logger.error(`Error creating track ${youtubeId}: ${err.message}`);
      throw err;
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
    return this.trackModel
      .find()
      .sort({ playCount: -1 })
      .limit(limit)
      .exec();
  }
}
