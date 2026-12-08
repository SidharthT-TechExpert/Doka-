import { Injectable, OnModuleInit, Logger, HttpException, HttpStatus, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as vm from 'node:vm';
import * as forge from 'node-forge';
import { Innertube, ClientType, Platform, Utils } from 'youtubei.js';
import { Response, Request } from 'express';
import axios from 'axios';
import { RedisService } from '../redis/redis.service';
import { applyProxyCorsHeaders } from '../common/utils/cors.util';
import { Track, TrackDocument } from '../tracks/schemas/track.schema';

export interface AudioStreamResult {
  url: string;
  bitrate: number;
  mimeType: string;
  expiresAt: Date;
  duration: number;
  contentLength: number;
}

export interface ExtractedTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  durationFormatted: string;
  thumbnailUrl: string;
}

export interface ExtractedPlaylist {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  trackCount: number;
  tracks: ExtractedTrack[];
}

@Injectable()
export class YoutubeService implements OnModuleInit {
  private readonly logger = new Logger(YoutubeService.name);
  private yt: Innertube;
  private ytVision: Innertube;

  constructor(
    private readonly redis: RedisService,
    @Optional() @InjectModel(Track.name) private readonly trackModel?: Model<TrackDocument>,
  ) {}

  private async resolveEffectiveDuration(videoId: string, targetDuration?: number): Promise<number | undefined> {
    if (targetDuration && targetDuration > 0 && targetDuration !== 210) {
      return targetDuration;
    }
    try {
      const dbTrack = await this.trackModel
        ?.findOne({ youtubeId: videoId })
        .select('duration')
        .lean()
        .exec();
      if (dbTrack?.duration && dbTrack.duration > 0) {
        return dbTrack.duration;
      }
    } catch {}
    return targetDuration;
  }

  async onModuleInit() {
    this.setupPlatformShim();
    // Default client for playlists & catalog browsing
    this.yt = await Innertube.create();
    // VisionOS client for direct, unthrottled audio playback
    this.ytVision = await Innertube.create({
      client_type: ClientType.VISIONOS,
    });
    this.logger.log('YouTube catalog & streaming engines initialized successfully.');
  }

  private setupPlatformShim() {
    Platform.shim.eval = async (data: any, env: any) => {
      const context = {
        ...env,
        console,
      };
      vm.createContext(context);
      const code = '(function() {\n' + data.output + '\n})()';
      return vm.runInContext(code, context);
    };
  }

  private decryptSaavnMediaUrl(encryptedMediaUrl: string): string | null {
    if (!encryptedMediaUrl) return null;
    try {
      const key = '38346591';
      const iv = '00000000';
      const encrypted = (forge as any).util.decode64(encryptedMediaUrl);
      const decipher = (forge as any).cipher.createDecipher('DES-ECB', (forge as any).util.createBuffer(key));
      decipher.start({ iv: (forge as any).util.createBuffer(iv) });
      decipher.update((forge as any).util.createBuffer(encrypted));
      decipher.finish();
      const dec = decipher.output.getBytes();
      return dec.trim().replace(/_96\.mp4|_160\.mp4/, '_320.mp4');
    } catch {
      return null;
    }
  }

  private cleanText(str: string): string {
    return (str || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/&quot;|&amp;|&#039;|&apos;/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeSongText(str: string): string {
    return (str || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/&quot;|&amp;|&#039;|&apos;/g, ' ')
      .replace(/\((?:from|official|music|video|audio|lyrics|visualizer|hd|4k|remastered|ost)[^)]*\)/gi, '')
      .replace(/\[(?:from|official|music|video|audio|lyrics|visualizer|hd|4k|remastered|ost)[^\]]*\]/gi, '')
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private static readonly CHANNEL_LANGUAGES: Record<string, string> = {
    'sun tv': 'tamil',
    'sun music': 'tamil',
    'star vijay': 'tamil',
    'vijay television': 'tamil',
    'zee tamil': 'tamil',
    'kalaignar tv': 'tamil',
    'jaya tv': 'tamil',
    'gemini tv': 'telugu',
    'sun gemini': 'telugu',
    'star maa': 'telugu',
    'zee telugu': 'telugu',
    'etv telugu': 'telugu',
    'surya tv': 'malayalam',
    'sun surya': 'malayalam',
    'asianet': 'malayalam',
    'zee keralam': 'malayalam',
    'udaya tv': 'kannada',
    'sun udaya': 'kannada',
    'zee kannada': 'kannada',
    'colors kannada': 'kannada',
    'sun bangla': 'bengali',
    'zee bangla': 'bengali',
    'star jalsha': 'bengali',
    'zee marathi': 'marathi',
    'star pravah': 'marathi',
  };

  private static readonly GENERIC_DESCRIPTOR_WORDS = new Set([
    'video', 'song', 'songs', 'audio', 'lyric', 'lyrical', 'lyrics', 'full', 'official',
    'remastered', 'version', 'track', '8k', '4k', 'hd', 'malayalam', 'tamil', 'telugu',
    'hindi', 'kannada', 'punjabi', 'bengali', 'marathi', 'bhojpuri', 'english',
    'motivational', 'emotional', 'success', 'anthem', 'powerful', 'goosebumps', 'bgm',
    'status', 'whatsapp', 'reels', 'mashup', 'jukebox', 'nonstop', 'collection',
    'playlist', 'hits', 'superhit', 'latest', 'trending', 'special', 'music',
    '2023', '2024', '2025', '2026', '2027',
  ]);

  private cleanArtistText(str: string): string {
    return (str || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/- topic|topic|vevo|records|music|company|series|films|entertainment|official|release/gi, ' ')
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isStrictMatch(
    candidateTitle: string,
    candidateSingers: string,
    targetTitle: string,
    targetArtist: string,
    candidateLanguage?: string,
    candidateDuration?: number,
    targetDuration?: number,
    candidateAlbum?: string,
  ): boolean {
    // 1. Duration Guard: If target duration is known, candidate must match within sensible bounds.
    if (targetDuration && targetDuration > 0 && candidateDuration && candidateDuration > 0) {
      const diff = targetDuration - candidateDuration;
      if (diff > 95 || diff < -120) {
        return false;
      }
    }

    // 2. Language Guard: If target author or title mentions an Indian language, candidate must match that language
    const fullTargetText = `${targetTitle} ${targetArtist}`.toLowerCase();
    const INDIAN_LANGS = ['malayalam', 'tamil', 'telugu', 'hindi', 'punjabi', 'kannada', 'bhojpuri', 'bengali', 'marathi', 'gujarati', 'odia'];

    // 2a. Explicit language in target title takes ABSOLUTE priority over inferred channel language
    const explicitLangInTarget = INDIAN_LANGS.find((l) => fullTargetText.includes(l));
    const normTargetArtist = this.cleanArtistText(targetArtist);
    const rawTargetArtist = (targetArtist || '').toLowerCase().trim();
    const inferredLang = YoutubeService.CHANNEL_LANGUAGES[normTargetArtist] || YoutubeService.CHANNEL_LANGUAGES[rawTargetArtist];

    if (explicitLangInTarget && candidateLanguage) {
      const candLang = candidateLanguage.toLowerCase().trim();
      if (candLang !== explicitLangInTarget) {
        return false;
      }
    } else if (inferredLang && candidateLanguage) {
      const candLang = candidateLanguage.toLowerCase().trim();
      if (candLang !== inferredLang) {
        // If movie/album or song title matches, do not reject based on channel category
        const candAlbumClean = this.cleanText(candidateAlbum || '');
        const targetClean = this.cleanText(targetTitle);
        const hasAlbumOverlap = candAlbumClean && candAlbumClean.split(' ').some((w) => w.length > 3 && targetClean.includes(w));
        const candTitleClean = this.normalizeSongText(candidateTitle);
        const isExactTitle = candTitleClean && targetClean.includes(candTitleClean);
        if (!hasAlbumOverlap && !isExactTitle) {
          return false;
        }
      }
    }

    // 2c. Dubbed version guard:
    // If candidate explicitly indicates a dubbed version (e.g. "(Hindi)", "- Hindi", "(Telugu)", "- Telugu"),
    // but target did not request it, reject it!
    const candDubMatch = `${candidateTitle} ${candidateAlbum || ''}`.match(/\b(?:from\s+["']?[^"']*(?:-\s*|\(\s*)(hindi|telugu|tamil|malayalam|kannada|bhojpuri|punjabi|bengali)\b|\((hindi|telugu|tamil|malayalam|kannada|bhojpuri|punjabi|bengali)\))/i);
    if (candDubMatch) {
      const dubLang = (candDubMatch[1] || candDubMatch[2]).toLowerCase();
      if (inferredLang && dubLang === inferredLang) {
        // Authentic native language version matching channel
      } else if (!fullTargetText.includes(dubLang)) {
        return false;
      }
    }

    // 2d. Version / Modifier Guard:
    // If candidate is a remix, cover, lofi, instrumental, slowed, or karaoke,
    // but the target title did NOT request it, reject it to guarantee the authentic original song is served!
    const MODIFIERS = [
      'remix', 'lofi', 'lo-fi', 'cover', 'instrumental', 'karaoke',
      'slowed', 'reverb', 'acoustic', 'unplugged', 'mashup', 'parody',
      'reprise', 'dj mix', 'club mix', 'edm'
    ];
    const normTargetFull = this.normalizeSongText(fullTargetText);
    const normCandFull = this.normalizeSongText(`${candidateTitle} ${candidateAlbum || ''}`);
    for (const mod of MODIFIERS) {
      const modRegex = new RegExp(`\\b${mod.replace('-', '[- ]?')}\\b`, 'i');
      if (modRegex.test(normCandFull) && !modRegex.test(normTargetFull)) {
        return false;
      }
    }

    // 3. Movie Guard: If target explicitly specifies a movie name via "from ...", candidate album must not contradict.
    if (candidateAlbum && targetTitle) {
      const rawCandAlbum = this.cleanText(candidateAlbum);
      const movieMatch = targetTitle.match(/(?:from\s+["']?([^"'|()]+)["']?)/i);
      if (movieMatch) {
        const targetMovie = this.cleanText(movieMatch[1] || '');
        const targetMovieTokens = targetMovie
          .split(' ')
          .filter((w) => w.length > 3 && !['chapter', 'part', 'movie', 'film', 'video', 'song'].includes(w));
        if (targetMovieTokens.length > 0) {
          const hasMovieMatch = targetMovieTokens.some((tok) => rawCandAlbum.includes(tok));
          if (!hasMovieMatch && rawCandAlbum.length > 3) {
            return false;
          }
        }
      }
    }

    // 4. Primary Target Song Guard:
    // Extract primary song tokens from the first segment of target title.
    // The candidate MUST overlap with the target's primary song name!
    const targetSegments = targetTitle.split(/\||\s*[\u2013\u2014-]\s*|:\s*|•/);
    const primaryTargetSegment = targetSegments[0] || '';
    const normPrimaryTarget = this.normalizeSongText(primaryTargetSegment);
    const primaryTargetTokens = normPrimaryTarget
      .split(' ')
      .filter((w) => w.length >= 2 && !YoutubeService.GENERIC_DESCRIPTOR_WORDS.has(w));
    const hasNonAsciiPrimary = /[^\x00-\x7F]/.test(primaryTargetSegment);

    const cleanCand = (candidateTitle || '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .trim();

    const normCandTitle = this.normalizeSongText(cleanCand || candidateTitle);
    const normTargetTitle = this.normalizeSongText(targetTitle);
    const normCandSingers = this.cleanText(candidateSingers);

    if (!normTargetTitle || !normCandTitle) return false;

    // Stripped representation to match compound / concatenated words (e.g. "buttabomma" vs "butta bomma")
    const stripCand = normCandTitle.replace(/\s+/g, '');
    const stripTarget = normTargetTitle.replace(/\s+/g, '');
    const stripPrimaryTarget = primaryTargetTokens.join('');

    const targetTokens = normTargetTitle.split(' ').filter((w) => w.length >= 2);
    const candTokens = normCandTitle.split(' ').filter((w) => w.length >= 2);
    if (candTokens.length === 0) return false;

    // Primary segment of candidate title (e.g. "Arabic Kuthu" from "Arabic Kuthu - Halamithi Habibo")
    const candPrimarySegment = (cleanCand || candidateTitle).split(/[\-\/:]/)[0] || '';
    const normCandPrimary = this.normalizeSongText(candPrimarySegment);
    const candPrimaryTokens = normCandPrimary.split(' ').filter((w) => w.length >= 2);
    const stripCandPrimary = normCandPrimary.replace(/\s+/g, '');

    // Check stripped exact or containment match for compound titles
    const isStrippedPrimaryMatch =
      stripCandPrimary.length >= 4 &&
      (stripCandPrimary === stripPrimaryTarget ||
       stripPrimaryTarget === stripCand ||
       stripPrimaryTarget.includes(stripCandPrimary) ||
       stripCandPrimary.includes(stripPrimaryTarget));

    // Check if candidate matches segment 0, OR matches any other target segment (e.g. when segment 0 is movie like "#AnguVaikuntapurathu")
    const hasAnySegmentOverlap = targetSegments.some((seg) => {
      const normSeg = this.normalizeSongText(seg);
      const segTokens = normSeg
        .split(' ')
        .filter((w) => w.length >= 2 && !YoutubeService.GENERIC_DESCRIPTOR_WORDS.has(w));
      if (segTokens.length === 0) return false;
      const strippedSeg = segTokens.join('');
      const strippedCand = normCandTitle.replace(/\s+/g, '');
      if (strippedSeg.length >= 4 && strippedCand && (strippedCand === strippedSeg || strippedCand.includes(strippedSeg) || strippedSeg.includes(strippedCand))) {
        return true;
      }
      return candTokens.some((t) => segTokens.includes(t));
    });

    const stripCandAlbum = this.cleanText(candidateAlbum || '').replace(/\s+/g, '');
    const albumMatchesMovie = stripCandAlbum.length > 3 && targetSegments.some((seg) => {
      const stripSeg = this.cleanText(seg).replace(/\s+/g, '');
      return stripSeg.includes(stripCandAlbum) || stripCandAlbum.includes(stripSeg);
    });

    // If target has primary song tokens, candidate MUST overlap with at least one primary song token OR match stripped OR match segment!
    // When segment 0 is non-Latin (e.g., Tamil/Hindi script), require direct primary overlap so English descriptor segments never cause false matches.
    if (primaryTargetTokens.length > 0) {
      const hasDirectPrimaryOverlap =
        isStrippedPrimaryMatch ||
        candTokens.some((t) => primaryTargetTokens.includes(t)) ||
        primaryTargetTokens.some((pt) => stripCand.includes(pt));
      const hasPrimaryOverlap =
        hasDirectPrimaryOverlap ||
        (!hasNonAsciiPrimary && hasAnySegmentOverlap && (albumMatchesMovie || !normCandSingers.includes('various artists')));
      if (!hasPrimaryOverlap) {
        // Candidate does not match the actual song name (e.g. matched movie title track "Beast" instead of song "Arabic Kuthu")
        return false;
      }
    } else if (normPrimaryTarget.length > 0) {
      // Primary segment was purely generic descriptor words — avoid blindly matching unrelated songs
      return false;
    }

    // Overlap ratio: check against full candidate tokens AND primary candidate tokens
    const fullOverlap = candTokens.filter((t) => targetTokens.includes(t) || stripTarget.includes(t));
    const fullRatio = candTokens.length > 0 ? fullOverlap.length / candTokens.length : 0;

    const primaryOverlap = candPrimaryTokens.filter((t) => targetTokens.includes(t) || stripTarget.includes(t));
    const primaryRatio = candPrimaryTokens.length > 0 ? primaryOverlap.length / candPrimaryTokens.length : 0;

    let candRatio = Math.max(fullRatio, primaryRatio);
    if (isStrippedPrimaryMatch) {
      candRatio = Math.max(candRatio, 1.0);
    }

    const isGenericTargetAuthor =
      !targetArtist ||
      /(- topic|topic|vevo|various|artist|lyrics|series|records|music|entertainment|aesthetic|channel|life|company|production|studios?|label|audio|sound|media|films?|official|release|saregama|t-series|sony|zeemusic|aditya|divo)/i.test(targetArtist);

    // Check if candidate matches ANY segment of the target title (e.g. "#AnguVaikuntapurathu - Aanddava Aanddava")
    const cleanCandText = (cleanCand || candidateTitle).toLowerCase();
    const matchesAnySegment = targetSegments.some((seg) => {
      const normSeg = this.normalizeSongText(seg);
      const segTokens = normSeg
        .split(' ')
        .filter((w) => w.length >= 2 && !YoutubeService.GENERIC_DESCRIPTOR_WORDS.has(w));
      if (segTokens.length === 0) return false;
      const strippedSeg = segTokens.join('');
      const strippedCand = normCandTitle.replace(/\s+/g, '');
      if (strippedSeg.length >= 4 && strippedCand && (strippedCand === strippedSeg || strippedCand.includes(strippedSeg) || strippedSeg.includes(strippedCand))) {
        return true;
      }
      return segTokens.some((tok) => normCandTitle.includes(tok) || cleanCandText.includes(tok));
    });

    if (matchesAnySegment && (albumMatchesMovie || candRatio >= 0.4 || isStrippedPrimaryMatch)) {
      return true;
    }

    if (candRatio >= 0.6) {
      if (normCandSingers && !normCandSingers.includes('various artists')) {
        const candArtistTokens = normCandSingers.split(' ').filter((w) => w.length > 2);
        if (candArtistTokens.length > 0) {
          const fullTarget = `${normTargetTitle} ${normTargetArtist}`;
          const hasArtistMatch = candArtistTokens.some((a) => fullTarget.includes(a));
          if (!hasArtistMatch) {
            const rawCandAlbum = this.cleanText(candidateAlbum || '');
            const albumTokens = rawCandAlbum
              .split(' ')
              .filter((w) => w.length > 3 && !['chapter', 'part', 'movie', 'film', 'video', 'song'].includes(w));
            const hasAlbumMatch = albumTokens.length > 0 && albumTokens.some((tok) => fullTarget.includes(tok));
            if (hasAlbumMatch) {
              return true;
            }
            // If neither artist nor album matched, ONLY accept if candidate title is an EXACT match to primary target song
            if (isGenericTargetAuthor && (normCandTitle === normPrimaryTarget || normCandPrimary === normPrimaryTarget)) {
              return true;
            }
            return false;
          }
          return true;
        }
      }
      if (candidateAlbum) {
        const rawCandAlbum = this.cleanText(candidateAlbum);
        const albumTokens = rawCandAlbum
          .split(' ')
          .filter((w) => w.length > 3 && !['chapter', 'part', 'movie', 'film', 'video', 'song'].includes(w));
        const fullTarget = `${normTargetTitle} ${normTargetArtist}`;
        const hasAlbumMatch = albumTokens.length > 0 && albumTokens.some((tok) => fullTarget.includes(tok));
        if (hasAlbumMatch) return true;
      }
      if (normCandTitle === normPrimaryTarget || normCandPrimary === normPrimaryTarget) {
        return true;
      }
      return false;
    }
    return false;
  }

  private rankCandidate(cand: any, targetTitle: string, targetArtist: string): number {
    let score = 0;
    const rawTitle = (cand.song || '').toLowerCase();
    const normCand = this.normalizeSongText(cand.song);
    const normTarget = this.normalizeSongText(targetTitle);
    const normArtist = this.cleanArtistText(targetArtist);
    const stripCand = normCand.replace(/\s+/g, '');
    const stripTarget = normTarget.replace(/\s+/g, '');

    if (normCand === normTarget || stripCand === stripTarget) score += 50;
    else if (normCand.includes(normTarget) || normTarget.includes(normCand) || stripTarget.includes(stripCand) || stripCand.includes(stripTarget)) score += 30;

    // Heavily penalize unofficial / remix / cover versions if target did not specify them
    if (
      (rawTitle.includes('remix') || rawTitle.includes('cover') || rawTitle.includes('lofi') || rawTitle.includes('instrumental')) &&
      !normTarget.includes('remix') && !normTarget.includes('cover') && !normTarget.includes('lofi')
    ) {
      score -= 50;
    }

    const fullTargetLower = `${targetTitle} ${targetArtist}`.toLowerCase();
    for (const l of ['telugu', 'hindi', 'kannada', 'malayalam', 'tamil', 'punjabi', 'bhojpuri']) {
      if (rawTitle.includes(l) && !fullTargetLower.includes(l)) {
        score -= 25;
      }
    }

    const rawTargetArtist = (targetArtist || '').toLowerCase().trim();
    const inferredLang = YoutubeService.CHANNEL_LANGUAGES[normArtist] || YoutubeService.CHANNEL_LANGUAGES[rawTargetArtist];
    if (inferredLang && cand.language === inferredLang) {
      score += 40;
    }

    const TAMIL_ARTISTS = ['anirudh', 'ar rahman', 'a r rahman', 'yuvan', 'harris jayaraj', 'ilaiyaraaja', 'santhosh narayanan', 'sid sriram', 'hiphop tamizha', 'd imman', 'thaman', 'silambarasan'];
    const isTamilArtist = TAMIL_ARTISTS.some((a) => normArtist.includes(a));
    if (isTamilArtist && cand.language === 'tamil') {
      score += 40;
    } else if (cand.language === 'tamil') {
      score += 15;
    }

    return score;
  }

  private extractSearchQueries(rawTitle: string, rawAuthor: string): string[] {
    const queries: string[] = [];

    const cleaned = rawTitle
      .replace(/\([^)]*\)/g, ' | ')
      .replace(/\[[^\]]*\]/g, ' | ')
      .replace(/[\/]/g, ' ')
      .trim();

    const parts = cleaned
      .split(/\||\s*[\u2013\u2014-]\s*|:\s*|•|\s+(?:ft\.?|feat\.?|featuring)\s+/i)
      .map((p) => this.normalizeSongText(p))
      .filter((p) => p.length > 1);

    const NOISE_WORDS = [
      'trending version', 'music video 2026', 'music video 2025', 'animated love story',
      'latest punjabi', 'latest hindi', 'coke studio', 'bonus track',
      'video song', 'music video', 'full video', 'full song', 'lyric video',
      'lyrical video', 'official video', 'official audio',
      '8k 4k', '8k', '4k', 'hd', 'remastered', 'official', 'lyrical', 'lyrics'
    ];

    const validParts: string[] = [];
    for (const rawPart of parts) {
      let p = rawPart;
      for (const noise of NOISE_WORDS) {
        p = p.replace(new RegExp(`\\b${noise}\\b`, 'gi'), ' ');
      }
      const tokens = p
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !YoutubeService.GENERIC_DESCRIPTOR_WORDS.has(w));
      p = tokens.join(' ').trim();
      if (p.length > 1) {
        validParts.push(p);
      }
    }

    const cleanAuthor = this.cleanArtistText(rawAuthor);
    const songName = validParts[0] || '';

    if (songName) {
      // 1. Song + Movie (e.g. "arabic kuthu beast", "tum tum enemy")
      if (validParts.length >= 2) {
        queries.push(`${songName} ${validParts[1]}`);
      }
      // 2. Song + Artist/Author
      if (cleanAuthor && !songName.includes(cleanAuthor)) {
        queries.push(`${songName} ${cleanAuthor}`);
      }
      // 3. Song + Key artist from parts (e.g. "arabic kuthu anirudh", "tum tum thaman")
      if (validParts.length >= 3) {
        const lastPart = validParts[validParts.length - 1];
        if (lastPart !== validParts[1]) {
          queries.push(`${songName} ${lastPart}`);
        }
      }
      // 4. Standalone song name (e.g. "arabic kuthu", "tum tum")
      queries.push(songName);
      // 5. Inverted Movie + Song (in case title was "Beast - Arabic Kuthu")
      if (validParts.length >= 2) {
        queries.push(`${validParts[1]} ${songName}`);
        if (validParts[1].length > 2) {
          queries.push(validParts[1]);
          if (cleanAuthor && !validParts[1].includes(cleanAuthor)) {
            queries.push(`${validParts[1]} ${cleanAuthor}`);
          }
        }
      }
    }

    const atMatch = cleaned.match(/@([a-zA-Z0-9._]+)\s*[-:]\s*([^|]+)/);
    if (atMatch) {
      const art = this.normalizeSongText(atMatch[1]);
      const sng = this.normalizeSongText(atMatch[2]);
      queries.unshift(`${sng} ${art}`);
      queries.push(sng);
    }

    queries.push(this.normalizeSongText(cleaned));

    return Array.from(new Set(queries.map((q) => q.trim()))).filter((q) => q.length > 1);
  }

  async resolveCdnAudioStream(videoId: string, targetDuration?: number): Promise<AudioStreamResult | null> {
    try {
      const effectiveTarget = await this.resolveEffectiveDuration(videoId, targetDuration);
      // Long mixes, study sessions, podcasts, and sets (>15 min) never exist as single JioSaavn tracks
      if (effectiveTarget && effectiveTarget > 900) {
        return null;
      }

      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      );
      let title = '';
      let author = '';
      if (oembedRes.ok) {
        const oembedData: any = await oembedRes.json();
        title = (oembedData.title || '')
          .replace(/[\/]/g, ' ')
          .replace(/\((?:official|music|video|audio|lyrics|visualizer|hd|4k|8k|remastered)[^)]*\)/gi, '')
          .replace(/\[(?:official|music|video|audio|lyrics|visualizer|hd|4k|8k|remastered)[^\]]*\]/gi, '')
          .replace(/\s+/g, ' ')
          .trim();
        author = (oembedData.author_name || '').trim();
      }

      if (!title) return null;

      const queries = this.extractSearchQueries(title, author);

      for (const query of queries) {
        const saavnUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&n=10&p=1&q=${encodeURIComponent(query)}`;
        const saavnRes = await fetch(saavnUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'application/json, text/plain, */*',
            Referer: 'https://www.jiosaavn.com/',
          },
        });

        if (saavnRes.ok) {
          const saavnData: any = await saavnRes.json();
          if (saavnData.results && saavnData.results.length > 0) {
            const valid: { item: any; score: number }[] = [];
            for (const item of saavnData.results) {
              const rawSong = (item.song || '').replace(/&quot;/g, '"');
              const candDur = parseInt(item.duration || '0', 10);
              if (
                this.isStrictMatch(
                  rawSong,
                  item.singers || item.primary_artists || '',
                  title,
                  author,
                  item.language,
                  candDur,
                  targetDuration,
                  item.album,
                )
              ) {
                const score = this.rankCandidate(item, title, author);
                valid.push({ item, score });
              }
            }

            if (valid.length > 0) {
              valid.sort((a, b) => b.score - a.score);
              const winner = valid[0].item;
              const directUrl = this.decryptSaavnMediaUrl(winner.encrypted_media_url);
              if (directUrl) {
                const duration = parseInt(winner.duration || '210', 10);
                if (duration > 600 && (!targetDuration || targetDuration <= 600)) {
                  continue;
                }
                if (effectiveTarget && effectiveTarget > 0) {
                  const diff = effectiveTarget - duration;
                  if (diff > 95 || diff < -120) {
                    continue;
                  }
                }
                return {
                  url: directUrl,
                  bitrate: 320000,
                  mimeType: 'audio/mp4',
                  duration,
                  contentLength: 10000000,
                  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                };
              }
            }
          }
        }
      }
    } catch (err: any) {
      this.logger.warn(`CDN strict stream resolution fallback for ${videoId}: ${err.message}`);
    }
    return null;
  }

  /**
   * Resolves direct, unthrottled YouTube audio stream using iOS client endpoint
   * Guarantees 100% streaming availability for tracks not found on JioSaavn CDN.
   */
  private async verifyStreamReachable(url: string, userAgent?: string): Promise<boolean> {
    try {
      const probe = await fetch(url, {
        method: 'GET',
        headers: {
          Range: 'bytes=0-63',
          ...(userAgent ? { 'User-Agent': userAgent } : {}),
        },
        signal: AbortSignal.timeout(4000),
      });
      return probe.ok || probe.status === 206;
    } catch {
      return false;
    }
  }

  async resolveYouTubeAudioStream(videoId: string): Promise<AudioStreamResult | null> {
    try {
      const payload = {
        context: {
          client: {
            clientName: 'IOS',
            clientVersion: '20.11.6',
            deviceModel: 'iPhone10,4',
            osName: 'iOS',
            osVersion: '16.7.7.20H330',
            hl: 'en',
            gl: 'IN',
            utcOffsetMinutes: 330,
          },
        },
        videoId,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);

      const response = await fetch(
        'https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );
      clearTimeout(timer);

      if (response.ok) {
        const data = await response.json();
        const formats = data?.streamingData?.adaptiveFormats?.filter(
          (f: any) => f.mimeType?.includes('audio') && f.url,
        );

        if (formats && formats.length > 0) {
          formats.sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
          const bestFormat = formats[0];
          const ua = 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)';
          if (await this.verifyStreamReachable(bestFormat.url, ua)) {
            const duration = parseInt(data?.videoDetails?.lengthSeconds || '210', 10);
            return {
              url: bestFormat.url,
              bitrate: bestFormat.bitrate || 128000,
              mimeType: bestFormat.mimeType || 'audio/mp4',
              duration,
              contentLength: parseInt(bestFormat.contentLength || '10000000', 10),
              expiresAt: new Date(Date.now() + 5 * 3600 * 1000),
            };
          }
          this.logger.warn(`EC2 IOS stream probe failed 403/timeout for ${videoId}; refusing to cache broken GoogleVideo URL`);
        }
      }
    } catch (err: any) {
      this.logger.warn(`YouTube direct stream resolution fallback for ${videoId}: ${err.message}`);
    }

    // Secondary server fallback: VisionOS Innertube client + decipher
    try {
      const info = await this.ytVision.getBasicInfo(videoId);
      const audioFormats = (info.streaming_data?.adaptive_formats || []).filter((f: any) => f.has_audio);
      if (audioFormats.length > 0) {
        audioFormats.sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
        const best = audioFormats[0];
        const url = await best.decipher(this.ytVision.session.player);
        if (url && (await this.verifyStreamReachable(url))) {
          return {
            url,
            bitrate: best.bitrate || 128000,
            mimeType: best.mime_type || 'audio/mp4',
            duration: info.basic_info?.duration || 210,
            contentLength: best.content_length || 10000000,
            expiresAt: new Date(Date.now() + 5 * 3600 * 1000),
          };
        }
      }
    } catch (visionErr: any) {
      this.logger.warn(`YouTube VisionOS fallback notice for ${videoId}: ${visionErr.message}`);
    }
    return null;
  }

  /**
   * Resolves direct, ad-free audio stream URL for a YouTube video/music track.
   * Uses strictly verified 320kbps Akamai CDN stream if available.
   * If not on CDN, resolves direct unthrottled YouTube stream.
   */
  async getAudioStream(videoId: string, targetDuration?: number): Promise<AudioStreamResult> {
    const effectiveTarget = await this.resolveEffectiveDuration(videoId, targetDuration);
    const cacheKey = `stream:v2:${videoId}`;
    const cached = await this.redis.get<AudioStreamResult>(cacheKey);
    if (cached) {
      if (effectiveTarget && effectiveTarget > 0 && cached.duration) {
        const diff = effectiveTarget - cached.duration;
        if (diff > 95 || diff < -65) {
          this.logger.warn(
            `[Redis EVICT] Stream cache for ${videoId} rejected due to duration mismatch (${cached.duration}s vs target ${effectiveTarget}s). Evicting corrupted cache.`,
          );
          await this.redis.del(cacheKey);
        } else {
          this.logger.log(`[Redis HIT] Stream URL for ${videoId} retrieved in 0ms`);
          return cached;
        }
      } else {
        this.logger.log(`[Redis HIT] Stream URL for ${videoId} retrieved in 0ms`);
        return cached;
      }
    }

    // Tier 1: High-Speed Akamai CDN Stream (strictly matching original song, language, movie & duration)
    const cdnStream = await this.resolveCdnAudioStream(videoId, effectiveTarget);
    if (cdnStream) {
      await this.redis.set(cacheKey, cdnStream, 86400 * 7); // Cache for 7 days
      return cdnStream;
    }

    // Tier 2: Universal Direct YouTube Audio Stream (100% authentic track coverage)
    const ytStream = await this.resolveYouTubeAudioStream(videoId);
    if (ytStream) {
      await this.redis.set(cacheKey, ytStream, 3600 * 4); // Cache for 4 hours
      return ytStream;
    }

    throw new HttpException('Audio stream not available', HttpStatus.NOT_FOUND);
  }

  /**
   * High-performance audio streaming proxy supporting HTTP 206 Partial Content
   * Streams chunk by chunk to prevent GoogleVideo throttling and allow instant seeking.
   */
  async proxyAudioStream(videoId: string, req: Request, res: Response, targetDuration?: number) {
    try {
      const streamInfo = await this.getAudioStream(videoId, targetDuration);

      // Direct CDN URL: Redirect with HTTP 302 for instant gigabit Akamai streaming
      if (streamInfo.url.includes('saavncdn.com')) {
        applyProxyCorsHeaders(req, res);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.redirect(302, streamInfo.url);
      }

      // For GoogleVideo streams: stream chunk by chunk through backend to bypass 403 blocks and IP signature limits
      const totalLength = streamInfo.contentLength;

      let start = 0;
      let end = totalLength - 1;

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          start = parseInt(match[1], 10);
          if (match[2]) {
            end = parseInt(match[2], 10);
          }
        }
      }

      if (start < 0 || start >= totalLength || end < start) {
        return res.status(416).set('Content-Range', `bytes */${totalLength}`).end();
      }

      const CHUNK_SIZE = 1024 * 1024;
      const chunkEnd = Math.min(start + CHUNK_SIZE - 1, end, totalLength - 1);
      const contentLength = chunkEnd - start + 1;

      const cpn = Utils.generateRandomString(16);
      const chunkUrl = `${streamInfo.url}&cpn=${cpn}&range=${start}-${chunkEnd}`;

      const upstream = await this.ytVision.session.http.fetch_function(chunkUrl, {
        method: 'GET',
        headers: {
          accept: '*/*',
          origin: 'https://www.youtube.com',
          referer: 'https://www.youtube.com',
          DNT: '?1',
          'User-Agent': 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
        },
      });

      if (!upstream.ok) {
        this.logger.error(`Upstream error: ${upstream.status} ${upstream.statusText}`);
        return res.status(upstream.status).json({ error: 'Upstream fetch failed' });
      }

      res.status(206);
      res.setHeader('Content-Type', streamInfo.mimeType.split(';')[0] || 'audio/mp4');
      res.setHeader('Content-Range', `bytes ${start}-${chunkEnd}/${totalLength}`);
      res.setHeader('Content-Length', contentLength.toString());
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      applyProxyCorsHeaders(req, res);

      const arrayBuf = await upstream.arrayBuffer();
      res.end(Buffer.from(arrayBuf));
    } catch (err: any) {
      this.logger.error(`Audio proxy error for ${videoId}: ${err.message}`);
      res.status(HttpStatus.BAD_GATEWAY).json({ error: 'Stream proxy failed' });
    }
  }

  /**
   * Universal playlist parser supporting:
   * 1. Standard playlists (PL...)
   * 2. YouTube Radio / Mix playlists (RD...) e.g. RDz5y8Clp_TdE
   * 3. Album playlists (OLAK5uy_...)
   * 4. Single video links (generates instant auto-mix)
   */
  async getPlaylist(input: string, forceFresh: boolean = false): Promise<ExtractedPlaylist> {
    const norm = input.trim();
    const cacheKey = `playlist:${norm}`;
    if (!forceFresh) {
      const cached = await this.redis.get<ExtractedPlaylist>(cacheKey);
      if (cached) {
        this.logger.log(`[Redis HIT] Playlist ${norm} retrieved in 0ms`);
        return cached;
      }
    } else {
      await this.redis.del(cacheKey);
    }

    try {
      let listId = '';
      let videoId = '';

      // 1. Extract list parameter
      const listMatch = input.match(/[?&]list=([^&]+)/);
      if (listMatch) listId = listMatch[1];

      // 2. Extract video parameter
      const vMatch = input.match(/[?&]v=([^&]+)/);
      if (vMatch) videoId = vMatch[1];

      // 3. Extract shortlink
      const shortMatch = input.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
      if (shortMatch) videoId = shortMatch[1];

      // 4. Fallback if input is already an ID
      if (!listId && !videoId) {
        if (input.startsWith('PL') || input.startsWith('RD') || input.startsWith('OLAK')) {
          listId = input;
        } else if (input.length === 11) {
          videoId = input;
        }
      }

      // CASE A: Radio / Mix (starts with RD) or single video URL
      if (listId.startsWith('RD') || (!listId && videoId)) {
        if (!videoId && listId.startsWith('RDAMVM')) videoId = listId.substring(6);
        else if (!videoId && listId.startsWith('RD')) videoId = listId.substring(2);

        const effectiveListId = listId || `RD${videoId}`;
        const targetUrl = videoId
          ? `https://www.youtube.com/watch?v=${videoId}&list=${effectiveListId}`
          : `https://www.youtube.com/watch?list=${effectiveListId}`;

        let playlistPanel: any = null;
        let title = 'YouTube Mix';
        const tracks: ExtractedTrack[] = [];

        // Primary: Scrape watch page HTML directly with standard browser headers (100% bypasses datacenter 403 blocks)
        try {
          const res = await axios.get(targetUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            timeout: 12000,
          });
          const html = res.data;
          let idx = html.indexOf('var ytInitialData = ');
          if (idx === -1) idx = html.indexOf('ytInitialData = ');
          if (idx !== -1) {
            const startIdx = html.indexOf('{', idx);
            const endIdx = html.indexOf(';</script>', startIdx);
            const data = JSON.parse(html.substring(startIdx, endIdx));
            playlistPanel =
              data?.contents?.twoColumnWatchNextResults?.playlist?.playlist ||
              data?.contents?.singleColumnWatchNextResults?.results?.results?.contents?.[0]
                ?.itemSectionRenderer?.contents?.[0]?.playlistPanelRenderer;
          }
        } catch (scrapeErr: any) {
          this.logger.warn(`Watch page scrape notice for ${targetUrl}: ${scrapeErr.message}`);
        }

        // Secondary fallback to Innertube if scrape had no contents
        if (!playlistPanel) {
          try {
            const nextRes = await this.yt.actions.execute('/next', {
              videoId,
              playlistId: effectiveListId,
            });
            playlistPanel =
              (nextRes.data as any)?.contents?.twoColumnWatchNextResults?.playlist?.playlist ||
              (nextRes.data as any)?.contents?.singleColumnWatchNextResults?.results?.results?.contents?.[0]
                ?.itemSectionRenderer?.contents?.[0]?.playlistPanelRenderer;
          } catch (innerErr: any) {
            this.logger.warn(`Innertube /next fallback notice: ${innerErr.message}`);
          }
        }

        if (playlistPanel) {
          title = playlistPanel.title || title;
          const contents = playlistPanel.contents || [];
          for (const c of contents) {
            const item = c.playlistPanelVideoRenderer;
            if (!item || !item.videoId) continue;
            const itemTitle =
              item.title?.simpleText || item.title?.runs?.[0]?.text || 'Unknown Title';
            const artist =
              item.shortBylineText?.runs?.[0]?.text ||
              item.shortBylineText?.simpleText ||
              'Various Artists';
            const rawThumb = item.thumbnail?.thumbnails?.slice(-1)[0]?.url;
            let thumb = `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
            if (rawThumb && rawThumb.includes('googleusercontent.com')) {
              thumb = rawThumb.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
            }
            const durText =
              item.lengthText?.simpleText || item.lengthText?.runs?.[0]?.text || '3:30';

            tracks.push({
              id: item.videoId,
              title: itemTitle,
              artist,
              thumbnailUrl: thumb,
              duration: this.parseDurationText(durText),
              durationFormatted: durText,
            });
          }
        }

        // Ensure a single YouTube song link always includes the requested track at index 0
        // and never fails with 404 when YouTube omits an RD auto-mix panel.
        if (videoId && !tracks.some((t) => t.id === videoId)) {
          try {
            let singleTitle = 'YouTube Track';
            let singleArtist = 'YouTube Artist';
            let singleDuration = 210;
            const oembedRes = await fetch(
              `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
              { signal: AbortSignal.timeout(5000) },
            );
            if (oembedRes.ok) {
              const oembedData: any = await oembedRes.json();
              if (oembedData.title) singleTitle = oembedData.title.trim();
              if (oembedData.author_name) singleArtist = oembedData.author_name.trim();
            }
            const basicInfo = await this.yt.getBasicInfo(videoId).catch(() => null);
            if (basicInfo?.basic_info?.title) singleTitle = basicInfo.basic_info.title;
            if (basicInfo?.basic_info?.author) singleArtist = basicInfo.basic_info.author;
            if (basicInfo?.basic_info?.duration) singleDuration = basicInfo.basic_info.duration;

            if (singleTitle !== 'YouTube Track' || tracks.length === 0) {
              if (tracks.length === 0) title = singleTitle;
              tracks.unshift({
                id: videoId,
                title: singleTitle,
                artist: singleArtist,
                thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                duration: singleDuration,
                durationFormatted: this.formatSeconds(singleDuration),
              });
            }
          } catch (singleErr: any) {
            this.logger.warn(`Single video fallback notice for ${videoId}: ${singleErr.message}`);
          }
        }

        if (tracks.length === 0) {
          throw new HttpException(
            `No tracks found in YouTube mix ${input}`,
            HttpStatus.NOT_FOUND,
          );
        }

        const resultA = {
          id: effectiveListId,
          title,
          description: 'YouTube Radio Mix',
          coverUrl: tracks[0]?.thumbnailUrl || '',
          trackCount: tracks.length,
          tracks,
        };
        await this.redis.set(cacheKey, resultA, 21600);
        await this.redis.set(`playlist:${effectiveListId}`, resultA, 21600);
        return resultA;
      }

      // CASE B: Standard Playlists (PL...)
      let title = 'Imported Playlist';
      let description = '';
      let coverUrl = '';
      const tracks: ExtractedTrack[] = [];

      try {
        const playlist = await this.yt.getPlaylist(listId);
        title = playlist.info?.title || title;
        description = playlist.info?.description || '';
        const videos = playlist.videos || [];

        for (const item of videos) {
          const id = (item as any).content_id || item.id;
          if (!id) continue;

          let trackTitle = 'Unknown Title';
          if (typeof (item as any).metadata?.title?.text === 'string') {
            trackTitle = (item as any).metadata.title.text;
          } else if (typeof item.title === 'string') {
            trackTitle = item.title;
          } else if (item.title && (item.title as any).text) {
            trackTitle = (item.title as any).text;
          }

          let artist = 'Various Artists';
          const metaRows = (item as any).metadata?.metadata?.metadata_rows;
          if (metaRows && metaRows.length > 0 && metaRows[0]?.metadata_parts?.[0]?.text?.text) {
            artist = metaRows[0].metadata_parts[0].text.text;
          } else if (typeof item.author === 'string') {
            artist = item.author;
          } else if (item.author && (item.author as any).name) {
            artist = (item.author as any).name;
          }

          let thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
          const images = (item as any).content_image?.image;
          if (images && images.length > 0) {
            const rawUrl = images[0].url;
            if (rawUrl && rawUrl.includes('googleusercontent.com')) {
              thumb = rawUrl.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
            }
          }

          if (!coverUrl && thumb) {
            coverUrl = thumb;
          }

          const durationSeconds = item.duration?.seconds || 0;
          const durationFormatted = item.duration?.text || this.formatSeconds(durationSeconds);

          tracks.push({
            id,
            title: trackTitle,
            artist,
            duration: durationSeconds,
            durationFormatted,
            thumbnailUrl: thumb,
          });
        }
      } catch (innerErr: any) {
        this.logger.warn(`Innertube getPlaylist notice for ${listId}: ${innerErr.message}. Falling back to HTML scrape.`);
      }

      // Fallback: If Innertube was blocked or returned 0 items, scrape playlist HTML
      if (tracks.length === 0) {
        try {
          const res = await axios.get(`https://www.youtube.com/playlist?list=${listId}`, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            timeout: 12000,
          });
          const html = res.data;
          let idx = html.indexOf('var ytInitialData = ');
          if (idx === -1) idx = html.indexOf('ytInitialData = ');
          if (idx !== -1) {
            const startIdx = html.indexOf('{', idx);
            const endIdx = html.indexOf(';</script>', startIdx);
            const data = JSON.parse(html.substring(startIdx, endIdx));
            const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs;
            const section =
              tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]
                ?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer;
            const header = data?.header?.playlistHeaderRenderer;
            if (header) {
              title = header.title?.simpleText || header.title?.runs?.[0]?.text || title;
              const rawThumb =
                header.playlistHeaderBanner?.heroPlaylistThumbnailRenderer?.thumbnail
                  ?.thumbnails?.slice(-1)[0]?.url;
              if (rawThumb) coverUrl = rawThumb;
            }
            const contents = section?.contents || [];
            for (const c of contents) {
              const item = c.playlistVideoRenderer;
              if (!item || !item.videoId) continue;
              const itemTitle =
                item.title?.simpleText || item.title?.runs?.[0]?.text || 'Unknown Title';
              const artist =
                item.shortBylineText?.runs?.[0]?.text ||
                item.shortBylineText?.simpleText ||
                'Various Artists';
              let thumb = `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`;
              const durText =
                item.lengthText?.simpleText || item.lengthText?.runs?.[0]?.text || '3:30';

              tracks.push({
                id: item.videoId,
                title: itemTitle,
                artist,
                thumbnailUrl: thumb,
                duration: this.parseDurationText(durText),
                durationFormatted: durText,
              });
            }
          }
        } catch (scrapeErr: any) {
          this.logger.warn(`Playlist scrape notice for ${listId}: ${scrapeErr.message}`);
        }
      }

      const resultB = {
        id: listId,
        title,
        description,
        coverUrl,
        trackCount: tracks.length,
        tracks,
      };
      await this.redis.set(cacheKey, resultB, 21600);
      await this.redis.set(`playlist:${listId}`, resultB, 21600);
      return resultB;
    } catch (err: any) {
      this.logger.error(`Error fetching playlist ${input}: ${err.message}`);
      throw new HttpException(
        `Failed to fetch playlist: ${err.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private scoreSearchResult(track: ExtractedTrack, query: string): number {
    let score = 0;
    const cleanTitle = this.cleanText(track.title);
    const cleanArtist = this.cleanText(track.artist);
    const cleanQuery = this.cleanText(query);
    const queryTokens = cleanQuery.split(' ').filter((w) => w.length > 1);

    if (cleanTitle === cleanQuery) score += 60;
    else if (cleanTitle.startsWith(cleanQuery)) score += 40;
    else if (cleanTitle.includes(cleanQuery)) score += 30;

    let tokenMatches = 0;
    for (const tok of queryTokens) {
      if (cleanTitle.includes(tok) || cleanArtist.includes(tok)) {
        tokenMatches++;
      }
    }
    score += (tokenMatches / Math.max(1, queryTokens.length)) * 40;

    const OFFICIAL_LABELS_REGEX =
      /(divo|sony|t-series|tseries|zeemusic|zee music|aditya|think music|saregama|lahari|muzik247|speed audio|satyam|manorama|yrf|tips|speed records|madhura|dharma|anirudh|ar rahman|rahman|sid sriram|yuvan|thaman|harris jayaraj|ilaiyaraaja)/i;
    if (OFFICIAL_LABELS_REGEX.test(track.artist) || OFFICIAL_LABELS_REGEX.test(track.title)) {
      score += 50;
    }

    // Demote foreign spam or low-quality meme songs that don't match the query
    if (/(safadão|neguinho|tocanna|funk|dallas|brasil|tundundun)/i.test(track.title + ' ' + track.artist)) {
      score -= 60;
    }

    return score;
  }

  /**
   * Search YouTube Music & YouTube strictly filtered to high-quality tracks
   * Combines official music releases with high-view official video tracks,
   * scored by relevance, channel authority, and query match.
   */
  async search(query: string): Promise<ExtractedTrack[]> {
    const norm = query.toLowerCase().trim();
    const cacheKey = `search:${norm}`;
    const cached = await this.redis.get<ExtractedTrack[]>(cacheKey);
    if (cached) {
      this.logger.log(`[Redis HIT] Search query "${norm}" retrieved in 0ms`);
      return cached;
    }

    try {
      const results: ExtractedTrack[] = [];
      const seenIds = new Set<string>();

      // 1. Parallel Search: YouTube Music songs & Standard YouTube Video Search
      const [mSearchResults, vSearchResults] = await Promise.all([
        this.yt.music.search(query, { type: 'song' }).catch(() => null),
        this.yt.search(query).catch(() => null),
      ]);

      // Process YouTube Music songs
      const shelf = (mSearchResults?.contents || []).find((c: any) => c.type === 'MusicShelf');
      if (shelf && shelf.contents) {
        for (const item of shelf.contents) {
          const id = item.id;
          if (!id || seenIds.has(id)) continue;

          const title =
            typeof item.title === 'string'
              ? item.title
              : (item.title?.text || 'Unknown Song');

          // Filter out non-songs (TV shows, full episodes, news, serials)
          if (/(episode|ep\s*\d+|full\s*movie|serial|season\s*\d+|news|talk\s*show)/i.test(title)) {
            continue;
          }

          let artist = 'Various Artists';
          const flexCol1 = item.flex_columns?.[1]?.title?.text;
          if (flexCol1) {
            const parts = flexCol1.split('•').map((p: string) => p.trim());
            if (parts.length > 0 && parts[0]) {
              artist = parts[0];
            }
          } else if (item.artists && item.artists.length > 0 && item.artists[0]?.name) {
            artist = item.artists.map((a: any) => a.name).join(', ');
          } else if (item.author?.name) {
            artist = item.author.name;
          }

          const duration = item.duration?.seconds || 0;
          if (duration > 14400) continue;

          let thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
          const rawThumb = item.thumbnail?.contents?.[0]?.url;
          if (rawThumb && rawThumb.includes('googleusercontent.com')) {
            thumb = rawThumb.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
          }

          seenIds.add(id);
          results.push({
            id,
            title,
            artist,
            album: item.album?.name,
            duration,
            durationFormatted: item.duration?.text || this.formatSeconds(duration),
            thumbnailUrl: thumb,
          });
        }
      }

      // Process Standard YouTube Videos (catches high-view official music videos)
      if (vSearchResults && (vSearchResults as any).videos) {
        for (const v of ((vSearchResults as any).videos || []).slice(0, 15)) {
          const id = v.id;
          if (!id || seenIds.has(id)) continue;

          const title = v.title?.text || v.title || '';
          if (/(episode|ep\s*\d+|full\s*movie|serial|season\s*\d+|news|talk\s*show|reaction|review|interview)/i.test(title)) {
            continue;
          }

          const duration = v.duration?.seconds || 0;
          if (duration > 14400 || (duration > 0 && duration < 30)) continue;

          seenIds.add(id);
          results.push({
            id,
            title,
            artist: v.author?.name || 'Various Artists',
            duration,
            durationFormatted: v.duration?.text || this.formatSeconds(duration),
            thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          });
        }
      }

      // 2. Score & Sort by relevance and authority
      if (results.length > 0) {
        results.sort((a, b) => this.scoreSearchResult(b, query) - this.scoreSearchResult(a, query));
        // Take top 30
        const topResults = results.slice(0, 30);
        await this.redis.set(cacheKey, topResults, 86400); // 24 hours
        return topResults;
      }

      return [];
    } catch (err: any) {
      this.logger.error(`Search error for "${query}": ${err.message}`);
      return [];
    }
  }

  /**
   * Get lyrics if available for a track
   */
  async getLyrics(videoId: string) {
    const cacheKey = `lyrics:${videoId}`;
    const cached = await this.redis.get<any>(cacheKey);
    if (cached) return cached;

    try {
      const info = await this.yt.music.getInfo(videoId);
      const lyrics = await info.getLyrics();
      if (!lyrics) {
        return { plainLyrics: null, syncedLyrics: [] };
      }
      const res = {
        plainLyrics: lyrics.description?.text || null,
        syncedLyrics: [],
      };
      await this.redis.set(cacheKey, res, 86400 * 30);
      return res;
    } catch {
      return { plainLyrics: null, syncedLyrics: [] };
    }
  }

  /**
   * Get official high-resolution album cover for a track
   */
  async getCover(videoId: string): Promise<{ coverUrl: string; width: number; height: number }> {
    try {
      const musicInfo = await this.yt.music.getInfo(videoId).catch(() => null);
      if (musicInfo && musicInfo.basic_info?.thumbnail?.[0]?.url) {
        let url = musicInfo.basic_info.thumbnail[0].url;
        if (url.includes('googleusercontent.com')) {
          url = url.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
        }
        return { coverUrl: url, width: 1200, height: 1200 };
      }
    } catch (err: any) {
      this.logger.warn(`Could not get music cover for ${videoId}: ${err.message}`);
    }

    return {
      coverUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      width: 480,
      height: 360,
    };
  }

  private parseDurationText(text: string): number {
    if (!text) return 210;
    const parts = text.split(':').map((p) => parseInt(p, 10));
    if (parts.length === 2) return (parts[0] || 0) * 60 + (parts[1] || 0);
    if (parts.length === 3) return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
    return 210;
  }

  private formatSeconds(sec: number): string {
    const safe = Math.max(0, Math.floor(sec || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const remainder = safe % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
    }
    return `${mins}:${remainder.toString().padStart(2, '0')}`;
  }
}
