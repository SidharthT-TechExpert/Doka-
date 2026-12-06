import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type TrackDocument = Track & Document;

export interface LyricLine {
  startTimeMs: number;
  words: string;
}

@Schema({ timestamps: true })
export class Track {
  @Prop({ required: true, unique: true, index: true })
  youtubeId: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  artist: string;

  @Prop()
  album?: string;

  @Prop({ required: true, default: 0 })
  duration: number; // in seconds

  @Prop({ default: '0:00' })
  durationFormatted: string;

  @Prop({ default: '' })
  thumbnailUrl: string;

  @Prop()
  cachedAudioUrl?: string;

  @Prop()
  audioUrlExpiresAt?: Date;

  @Prop({ default: 'youtube', index: true })
  sourceType?: 'youtube' | 'upload';

  @Prop()
  mimeType?: string;

  @Prop()
  gridFsFileId?: string;

  @Prop()
  fileSize?: number;

  @Prop({ default: 0 })
  playCount: number;

  @Prop({ type: [{ startTimeMs: Number, words: String }], default: [] })
  syncedLyrics?: LyricLine[];

  @Prop()
  plainLyrics?: string;
}

export const TrackSchema = SchemaFactory.createForClass(Track);
TrackSchema.index({ title: 'text', artist: 'text' });
