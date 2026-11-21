import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { History, HistoryDocument } from './schemas/history.schema';
import { TracksService } from '../tracks/tracks.service';

@Injectable()
export class HistoryService {
  constructor(
    @InjectModel(History.name) private historyModel: Model<HistoryDocument>,
    private readonly tracksService: TracksService,
  ) {}

  async logPlay(
    youtubeId: string,
    listenedDurationSeconds: number = 0,
    completed: boolean = false,
  ): Promise<HistoryDocument> {
    const track = await this.tracksService.getOrCreateTrack(youtubeId);
    await this.tracksService.recordPlay(youtubeId);

    return this.historyModel.create({
      track: track._id,
      playedAt: new Date(),
      listenedDurationSeconds,
      completed,
    });
  }

  async getRecentHistory(limit: number = 30): Promise<HistoryDocument[]> {
    return this.historyModel
      .find()
      .populate('track')
      .sort({ playedAt: -1 })
      .limit(limit)
      .exec();
  }
}
