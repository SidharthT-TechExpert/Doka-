import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { Track } from '../../tracks/schemas/track.schema';

export type HistoryDocument = History & Document;

@Schema({ timestamps: true })
export class History {
  @Prop({ type: Types.ObjectId, ref: 'Track', required: true })
  track: Types.ObjectId | Track;

  @Prop({ required: true, default: Date.now, index: true })
  playedAt: Date;

  @Prop({ default: 0 })
  listenedDurationSeconds: number;

  @Prop({ default: false })
  completed: boolean;
}

export const HistorySchema = SchemaFactory.createForClass(History);
