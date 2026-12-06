import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { GridFSBucket, ObjectId } from 'mongodb';
import { createReadStream, promises as fsPromises } from 'fs';
import { extname, join } from 'path';
import { randomBytes } from 'crypto';
import { Readable } from 'stream';
import { execFile as execFileCb } from 'child_process';
import { promisify } from 'util';
import { tmpdir } from 'os';
import type { Response } from 'express';
import { Track, TrackDocument } from './schemas/track.schema';
import { Playlist, PlaylistDocument } from '../playlists/schemas/playlist.schema';
import { YoutubeService } from '../youtube/youtube.service';
import { RedisService } from '../redis/redis.service';

const execFile = promisify(execFileCb);

const ALLOWED_MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.mpeg': 'audio/mpeg',
  '.mpga': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.wave': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/opus',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
};

@Injectable()
export class TracksService {
  private readonly logger = new Logger(TracksService.name);

  constructor(
    @InjectModel(Track.name) private trackModel: Model<TrackDocument>,
    @InjectModel(Playlist.name) private playlistModel: Model<PlaylistDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly youtubeService: YoutubeService,
    private readonly redis: RedisService,
  ) {}

  private getUploadBucket(): GridFSBucket {
    const db = this.connection.db;
    if (!db) {
      throw new InternalServerErrorException('Database connection is not ready');
    }
    return new GridFSBucket(db, { bucketName: 'uploaded_media' });
  }

  private formatDuration(seconds: number): string {
    const safe = Math.max(0, Math.round(seconds || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  private resolveSafeMediaMimeType(originalname: string, mimetype?: string): string {
    const ext = extname(originalname || '').toLowerCase();
    const mime = (mimetype || '').toLowerCase().split(';')[0].trim();

    if (ext && ALLOWED_MEDIA_MIME_BY_EXT[ext]) {
      return ALLOWED_MEDIA_MIME_BY_EXT[ext];
    }
    if (
      (mime.startsWith('audio/') ||
        mime === 'video/mp4' ||
        mime === 'video/webm' ||
        mime === 'video/quicktime' ||
        mime === 'video/x-matroska' ||
        mime === 'video/x-msvideo') &&
      !mime.includes('svg') &&
      !mime.includes('html')
    ) {
      return mime;
    }

    throw new BadRequestException(
      'Unsupported file format. Please upload an audio or video file (MP3, M4A, MP4, WAV, AAC, OGG, FLAC, WebM, MOV, MKV, AVI).',
    );
  }

  private async probeDurationSeconds(filePath: string): Promise<number> {
    try {
      const { stdout } = await execFile(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          filePath,
        ],
        { timeout: 10000 },
      );
      const parsed = Number.parseFloat((stdout || '').trim());
      return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
    } catch {
      return 0;
    }
  }

  private async prepareMediaForUpload(
    sourcePath: string,
    mimeType: string,
  ): Promise<{ uploadPath: string; finalMimeType: string; finalSize?: number; tempOutPath?: string }> {
    if (!mimeType.startsWith('video/')) {
      return { uploadPath: sourcePath, finalMimeType: mimeType };
    }

    const tempOutPath = join(tmpdir(), `doga_audio_${Date.now()}_${randomBytes(6).toString('hex')}.m4a`);
    try {
      await execFile(
        'ffmpeg',
        ['-y', '-i', sourcePath, '-vn', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tempOutPath],
        { timeout: 60000 },
      );
      const stat = await fsPromises.stat(tempOutPath);
      if (stat.size > 1024) {
        return {
          uploadPath: tempOutPath,
          finalMimeType: 'audio/mp4',
          finalSize: stat.size,
          tempOutPath,
        };
      }
    } catch (err: any) {
      this.logger.warn(`Video-to-audio extraction skipped (${err?.message || 'ffmpeg unavailable'}), storing original file`);
    }

    await fsPromises.unlink(tempOutPath).catch(() => {});
    return { uploadPath: sourcePath, finalMimeType: mimeType };
  }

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
      if (track.sourceType === 'upload' || youtubeId.startsWith('upload_')) {
        return track;
      }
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

    if (youtubeId.startsWith('upload_')) {
      throw new NotFoundException('Uploaded track not found');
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
      { youtubeId: { $in: uniqueIds }, sourceType: { $ne: 'upload' } },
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
      if (t.sourceType === 'upload' || t.youtubeId?.startsWith('upload_')) {
        continue;
      }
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

  /**
   * Store an uploaded audio/video file inside MongoDB GridFS and create a Track record.
   */
  async uploadTrack(
    file: {
      path?: string;
      buffer?: Buffer;
      originalname: string;
      mimetype?: string;
      size: number;
    },
    input: {
      title: string;
      artist?: string;
      album?: string;
      duration?: number;
      thumbnailUrl?: string;
      playlistId?: string;
    },
  ): Promise<TrackDocument> {
    if (!file || (!file.path && !file.buffer)) {
      throw new BadRequestException('Audio or video file is required');
    }

    const title = (input.title || '').trim().slice(0, 150);
    if (!title) {
      if (file.path) await fsPromises.unlink(file.path).catch(() => {});
      throw new BadRequestException('Song title is required');
    }

    let mimeType: string;
    try {
      mimeType = this.resolveSafeMediaMimeType(file.originalname, file.mimetype);
    } catch (err) {
      if (file.path) await fsPromises.unlink(file.path).catch(() => {});
      throw err;
    }

    const artist = (input.artist || '').trim().slice(0, 100) || 'Uploaded by You';
    const album = (input.album || '').trim().slice(0, 120) || 'My Uploads';
    let duration = Math.max(0, Math.round(Number(input.duration) || 0));
    const youtubeId = `upload_${randomBytes(8).toString('hex')}`;
    const bucket = this.getUploadBucket();

    let tempOutPath: string | undefined;
    let uploadPath = file.path;
    let finalMimeType = mimeType;
    let finalSize = file.size || 0;
    let gridFsFileId: string;

    try {
      if (file.path) {
        if (duration <= 0) {
          duration = await this.probeDurationSeconds(file.path);
        }
        const prepared = await this.prepareMediaForUpload(file.path, mimeType);
        uploadPath = prepared.uploadPath;
        finalMimeType = prepared.finalMimeType;
        if (prepared.finalSize) finalSize = prepared.finalSize;
        tempOutPath = prepared.tempOutPath;
      }

      const storedFilename =
        finalMimeType === 'audio/mp4' && mimeType.startsWith('video/')
          ? `${(file.originalname || youtubeId).replace(/\.[^/.]+$/, '')}.m4a`
          : file.originalname || youtubeId;

      const uploadStream = bucket.openUploadStream(storedFilename, {
        contentType: finalMimeType,
        metadata: {
          youtubeId,
          title,
          artist,
          originalMimeType: mimeType,
        },
      });

      await new Promise<void>((resolve, reject) => {
        uploadStream.once('finish', () => resolve());
        uploadStream.once('error', (err) => reject(err));

        const readStream = uploadPath
          ? createReadStream(uploadPath)
          : Readable.from(file.buffer as Buffer);
        readStream.once('error', (err) => reject(err));
        readStream.pipe(uploadStream);
      });

      gridFsFileId = uploadStream.id.toString();
    } finally {
      if (file.path) {
        await fsPromises.unlink(file.path).catch(() => {});
      }
      if (tempOutPath) {
        await fsPromises.unlink(tempOutPath).catch(() => {});
      }
    }

    try {
      const track = await this.trackModel.create({
        youtubeId,
        title,
        artist,
        album,
        duration,
        durationFormatted: this.formatDuration(duration),
        thumbnailUrl: (input.thumbnailUrl || '').trim(),
        cachedAudioUrl: `/api/tracks/media/${youtubeId}`,
        sourceType: 'upload',
        mimeType: finalMimeType,
        gridFsFileId,
        fileSize: finalSize,
      });

      const targetPlaylistId = (input.playlistId || '').trim();
      if (targetPlaylistId && targetPlaylistId !== 'uploaded-tracks') {
        let playlist: PlaylistDocument | null = null;
        if (Types.ObjectId.isValid(targetPlaylistId)) {
          playlist = await this.playlistModel.findById(targetPlaylistId).exec();
        }
        if (!playlist) {
          playlist = await this.playlistModel.findOne({ youtubePlaylistId: targetPlaylistId }).exec();
        }
        if (playlist) {
          await this.playlistModel.updateOne(
            { _id: playlist._id },
            { $addToSet: { tracks: track._id } },
          );
          const refreshed = await this.playlistModel.findById(playlist._id).exec();
          if (refreshed) {
            refreshed.trackCount = refreshed.tracks.length;
            await refreshed.save();
          }
          await this.redis.del('playlists:all');
        }
      }

      return track;
    } catch (err) {
      await bucket.delete(new ObjectId(gridFsFileId)).catch(() => {});
      throw err;
    }
  }

  /**
   * List all uploaded songs stored in MongoDB, newest first.
   */
  async getUploadedTracks(): Promise<TrackDocument[]> {
    return this.trackModel
      .find({ sourceType: 'upload' })
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * Stream uploaded audio/video directly from MongoDB GridFS with HTTP 206 byte-range seeking support.
   */
  async streamUploadedMedia(
    trackId: string,
    rangeHeader: string | undefined,
    res: Response,
    isHead: boolean = false,
  ): Promise<void> {
    const query: any = Types.ObjectId.isValid(trackId)
      ? { $or: [{ youtubeId: trackId }, { _id: new Types.ObjectId(trackId) }], sourceType: 'upload' }
      : { youtubeId: trackId, sourceType: 'upload' };

    const track = await this.trackModel.findOne(query).exec();
    if (!track || !track.gridFsFileId) {
      throw new NotFoundException('Uploaded track media not found');
    }

    const bucket = this.getUploadBucket();
    const fileObjectId = new ObjectId(track.gridFsFileId);
    const files = await bucket.find({ _id: fileObjectId }).limit(1).toArray();
    if (!files || files.length === 0) {
      throw new NotFoundException('Uploaded media file missing from database');
    }

    const totalLength = files[0].length;
    const contentType = track.mimeType || (files[0] as any).contentType || 'audio/mpeg';
    const commonHeaders: Record<string, string> = {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    };

    if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
      const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
      const rawStart = match?.[1];
      const rawEnd = match?.[2];

      let start: number;
      let end: number;

      if (!rawStart && rawEnd) {
        const suffixLen = Number(rawEnd);
        start = Math.max(0, totalLength - suffixLen);
        end = totalLength - 1;
      } else {
        start = rawStart ? Number(rawStart) : 0;
        end = rawEnd ? Math.min(Number(rawEnd), totalLength - 1) : totalLength - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= totalLength ||
        start > end
      ) {
        res.status(416).set('Content-Range', `bytes */${totalLength}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(206).set({
        ...commonHeaders,
        'Content-Range': `bytes ${start}-${end}/${totalLength}`,
        'Content-Length': String(chunkSize),
      });

      if (isHead) {
        res.end();
        return;
      }

      // GridFSBucket end offset is exclusive, whereas HTTP Content-Range end is inclusive
      const downloadStream = bucket.openDownloadStream(fileObjectId, { start, end: end + 1 });
      res.once('close', () => downloadStream.destroy());
      downloadStream.once('error', (err) => {
        this.logger.error(`GridFS range stream error for ${track.youtubeId}: ${err.message}`);
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      downloadStream.pipe(res);
      return;
    }

    res.status(200).set({
      ...commonHeaders,
      'Content-Length': String(totalLength),
    });

    if (isHead) {
      res.end();
      return;
    }

    const downloadStream = bucket.openDownloadStream(fileObjectId);
    res.once('close', () => downloadStream.destroy());
    downloadStream.once('error', (err) => {
      this.logger.error(`GridFS stream error for ${track.youtubeId}: ${err.message}`);
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    downloadStream.pipe(res);
  }

  /**
   * Delete an uploaded track from MongoDB (Track + GridFS media + playlist references).
   */
  async deleteUploadedTrack(youtubeId: string): Promise<{ deleted: true; youtubeId: string }> {
    const track = await this.trackModel.findOne({ youtubeId, sourceType: 'upload' }).exec();
    if (!track) {
      throw new NotFoundException('Uploaded track not found');
    }

    if (track.gridFsFileId) {
      try {
        await this.getUploadBucket().delete(new ObjectId(track.gridFsFileId));
      } catch (err: any) {
        this.logger.warn(`GridFS delete warning for ${track.gridFsFileId}: ${err.message}`);
      }
    }

    const affectedPlaylists = await this.playlistModel.find({ tracks: track._id }).exec();
    if (affectedPlaylists.length > 0) {
      await this.playlistModel.updateMany(
        { tracks: track._id },
        { $pull: { tracks: track._id } },
      ).exec();
      for (const pl of affectedPlaylists) {
        const refreshed = await this.playlistModel.findById(pl._id).exec();
        if (refreshed) {
          refreshed.trackCount = refreshed.tracks.length;
          await refreshed.save();
        }
      }
      await this.redis.del('playlists:all');
    }

    await this.trackModel.deleteOne({ _id: track._id }).exec();
    return { deleted: true, youtubeId };
  }
}
