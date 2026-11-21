import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { Track } from '../../tracks/schemas/track.schema';

export type PlaylistDocument = Playlist & Document;

@Schema({ timestamps: true })
export class Playlist {
  @Prop({ required: true })
  title: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ default: '' })
  coverUrl: string;

  @Prop({ index: true })
  youtubePlaylistId?: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Track' }], default: [] })
  tracks: Types.ObjectId[] | Track[];

  @Prop({ default: false })
  isFavorite: boolean;

  @Prop({ default: 0 })
  trackCount: number;
}

export const PlaylistSchema = SchemaFactory.createForClass(Playlist);
