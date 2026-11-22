import { Injectable, OnModuleInit, Logger, HttpException, HttpStatus } from '@nestjs/common';
import * as vm from 'node:vm';
import * as forge from 'node-forge';
import { Innertube, ClientType, Platform, Utils } from 'youtubei.js';
import { Response, Request } from 'express';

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
      return dec.replace('_96.mp4', '_320.mp4');
    } catch {
      return null;
    }
  }

  private normalizeSongText(str: string): string {
    return (str || '')
      .toLowerCase()
      .replace(/&quot;|&amp;|&#039;|&apos;/g, ' ')
      .replace(/\((?:from|official|music|video|audio|lyrics|visualizer|hd|4k|remastered|ost)[^)]*\)/gi, '')
      .replace(/\[(?:from|official|music|video|audio|lyrics|visualizer|hd|4k|remastered|ost)[^\]]*\]/gi, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private cleanArtistText(str: string): string {
    return (str || '')
      .toLowerCase()
      .replace(/- topic|topic|vevo|records|music|company|series|films|entertainment|official|release/gi, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isStrictMatch(candidateTitle: string, candidateSingers: string, targetTitle: string, targetArtist: string): boolean {
    const normCandTitle = this.normalizeSongText(candidateTitle);
    const normTargetTitle = this.normalizeSongText(targetTitle);
    const normCandSingers = this.normalizeSongText(candidateSingers);
    const normTargetArtist = this.cleanArtistText(targetArtist);

    if (!normTargetTitle || !normCandTitle) return false;

    const isExactTitle = normCandTitle === normTargetTitle;
    const isSubstringTitle = normCandTitle.includes(normTargetTitle) || normTargetTitle.includes(normCandTitle);

    // If candidate has no singers metadata on Saavn, trust exact title match
    if (!normCandSingers && (isExactTitle || isSubstringTitle)) {
      return true;
    }

    // Exact or substring containment
    if (isExactTitle || isSubstringTitle) {
      if (normTargetArtist && normCandSingers) {
        const artistWords = normTargetArtist.split(' ').filter((w) => w.length > 2);
        if (artistWords.length === 0) return true;
        const hasArtistOverlap = artistWords.some((w) => normCandSingers.includes(w));
        return hasArtistOverlap;
      }
      return true;
    }

    // Token overlap check (>= 60% of significant words)
    const targetTokens = normTargetTitle.split(' ').filter((w) => w.length > 2);
    const candTokens = normCandTitle.split(' ').filter((w) => w.length > 2);
    if (targetTokens.length === 0) return false;

    const overlap = targetTokens.filter((t) => candTokens.includes(t));
    const ratio = overlap.length / targetTokens.length;

    if (ratio >= 0.6) {
      if (normTargetArtist && normCandSingers) {
        const artistWords = normTargetArtist.split(' ').filter((w) => w.length > 2);
        if (artistWords.length === 0) return true;
        const hasArtistOverlap = artistWords.some((w) => normCandSingers.includes(w));
        return hasArtistOverlap;
      }
      return true;
    }
    return false;
  }

  private rankCandidate(cand: any, targetTitle: string, targetArtist: string): number {
    let score = 0;
    const rawTitle = (cand.song || '').toLowerCase();
    const normCand = this.normalizeSongText(cand.song);
    const normTarget = this.normalizeSongText(targetTitle);
    const normArtist = this.cleanArtistText(targetArtist);

    if (normCand === normTarget) score += 50;
    else if (normCand.includes(normTarget)) score += 30;

    if (rawTitle.includes('telugu') || rawTitle.includes('hindi') || rawTitle.includes('kannada')) {
      score -= 20;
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
      .replace(/\((?:official|music|video|audio|lyrics|visualizer|hd|4k|8k|remastered|full video|full song|lyrical|bonus track)[^)]*\)/gi, '')
      .replace(/\[(?:official|music|video|audio|lyrics|visualizer|hd|4k|8k|remastered|full video|full song|lyrical|bonus track)[^\]]*\]/gi, '')
      .trim();

    const parts = cleaned.split(/\|| - |: |•/).map((p) => this.normalizeSongText(p)).filter((p) => p.length > 1);

    const NOISE_WORDS = ['full song', 'full video', 'latest punjabi', 'latest hindi', 'coke studio', 'season', 'bonus track', 'official', 'lyrical', 'video song', 'music video', 'trending version'];
    const validParts = parts.filter((p) => !NOISE_WORDS.some((noise) => p.includes(noise)));

    const cleanAuthor = this.cleanArtistText(rawAuthor);

    if (validParts.length > 0) {
      const mainSong = validParts[0];
      if (validParts.length > 1) {
        queries.push(`${mainSong} ${validParts[1]}`);
      }
      if (cleanAuthor && !mainSong.includes(cleanAuthor)) {
        queries.push(`${mainSong} ${cleanAuthor}`);
      }
      queries.push(mainSong);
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

  async resolveCdnAudioStream(videoId: string): Promise<AudioStreamResult | null> {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      );
      let title = '';
      let author = '';
      if (oembedRes.ok) {
        const oembedData: any = await oembedRes.json();
        title = (oembedData.title || '')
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
              if (this.isStrictMatch(rawSong, item.singers || '', title, author)) {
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
   * Resolves direct, ad-free audio stream URL for a YouTube video/music track.
   * Uses strictly verified 320kbps Akamai CDN stream.
   * If not on CDN, returns 404 immediately so client phone streams directly via mobile IP with zero hang.
   */
  async getAudioStream(videoId: string): Promise<AudioStreamResult> {
    const cdnStream = await this.resolveCdnAudioStream(videoId);
    if (cdnStream) {
      return cdnStream;
    }

    throw new HttpException('Track not available on CDN', HttpStatus.NOT_FOUND);
  }

  /**
   * High-performance audio streaming proxy supporting HTTP 206 Partial Content
   * Streams chunk by chunk to prevent GoogleVideo throttling and allow instant seeking.
   */
  async proxyAudioStream(videoId: string, req: Request, res: Response) {
    try {
      const streamInfo = await this.getAudioStream(videoId);

      // Direct CDN URL: Redirect with HTTP 302 for instant gigabit Akamai streaming
      if (streamInfo.url.includes('saavncdn.com')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.redirect(302, streamInfo.url);
      }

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

      const CHUNK_SIZE = 256 * 1024;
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
      res.setHeader('Access-Control-Allow-Origin', '*');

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
  async getPlaylist(input: string): Promise<ExtractedPlaylist> {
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
        const nextRes = await this.yt.actions.execute('/next', {
          videoId,
          playlistId: effectiveListId,
        });

        const playlistPanel =
          (nextRes.data as any)?.contents?.twoColumnWatchNextResults?.playlist?.playlist ||
          (nextRes.data as any)?.contents?.singleColumnWatchNextResults?.results?.results?.contents?.[0]
            ?.itemSectionRenderer?.contents?.[0]?.playlistPanelRenderer;

        const title = playlistPanel?.title || 'YouTube Mix';
        const contents = playlistPanel?.contents || [];
        const tracks: ExtractedTrack[] = [];

        for (const c of contents) {
          const item = c.playlistPanelVideoRenderer;
          if (!item || !item.videoId) continue;
          const itemTitle = item.title?.simpleText || item.title?.runs?.[0]?.text || 'Unknown Title';
          const artist = item.shortBylineText?.runs?.[0]?.text || item.shortBylineText?.simpleText || 'Various Artists';
          const rawThumb = item.thumbnail?.thumbnails?.slice(-1)[0]?.url;
          let thumb = `https://i.ytimg.com/vi/${item.videoId}/maxresdefault.jpg`;
          if (rawThumb && rawThumb.includes('googleusercontent.com')) {
            thumb = rawThumb.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
          }
          const durText = item.lengthText?.simpleText || item.lengthText?.runs?.[0]?.text || '3:30';

          tracks.push({
            id: item.videoId,
            title: itemTitle,
            artist,
            thumbnailUrl: thumb,
            duration: this.parseDurationText(durText),
            durationFormatted: durText,
          });
        }

        return {
          id: effectiveListId,
          title,
          description: 'YouTube Radio Mix',
          coverUrl: tracks[0]?.thumbnailUrl || '',
          trackCount: tracks.length,
          tracks,
        };
      }

      // CASE B: Standard Playlists (PL...)
      const playlist = await this.yt.getPlaylist(listId);
      const title = playlist.info?.title || 'Imported Playlist';
      const description = playlist.info?.description || '';
      let coverUrl = '';

      const tracks: ExtractedTrack[] = [];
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

        let thumb = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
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

      return {
        id: listId,
        title,
        description,
        coverUrl,
        trackCount: tracks.length,
        tracks,
      };
    } catch (err: any) {
      this.logger.error(`Error fetching playlist ${input}: ${err.message}`);
      throw new HttpException(
        `Failed to fetch playlist: ${err.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Search YouTube Music strictly filtered to the Song category
   * (Filters out TV shows, serial episodes, full movies, and non-music videos)
   */
  async search(query: string): Promise<ExtractedTrack[]> {
    try {
      const results: ExtractedTrack[] = [];

      // 1. Primary Search: YouTube Music strictly with { type: 'song' }
      const searchResults = await this.yt.music.search(query, { type: 'song' });
      const shelf = (searchResults.contents || []).find((c: any) => c.type === 'MusicShelf');

      if (shelf && shelf.contents) {
        for (const item of shelf.contents) {
          const id = item.id;
          if (!id) continue;

          const title =
            typeof item.title === 'string'
              ? item.title
              : (item.title?.text || 'Unknown Song');

          // Filter out non-songs (TV shows, full episodes, news, serials)
          if (/(episode|ep\s*\d+|full\s*movie|serial|season\s*\d+|news|talk\s*show)/i.test(title)) {
            continue;
          }

          // Extract Artist from flex column #2 (e.g. "Vijay Yesudas & Manjari • Ponmudipuzhayorathu • 4:32")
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

          // Strict Duration Check: Individual music tracks are rarely > 15 mins (900s)
          const duration = item.duration?.seconds || 0;
          if (duration > 900) continue; // Exclude 1-hour shows, movies, serials

          // High-Resolution 1200x1200 Square Album Cover
          let thumb = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
          const rawThumb = item.thumbnail?.contents?.[0]?.url;
          if (rawThumb && rawThumb.includes('googleusercontent.com')) {
            thumb = rawThumb.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
          }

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

      // 2. Secondary fallback (only if 0 results found): YouTube Music { type: 'video' } with strict music duration & title filtering
      if (results.length === 0) {
        const videoSearch = await this.yt.music.search(query, { type: 'video' }).catch(() => null);
        const videoShelf = (videoSearch?.contents || []).find((c: any) => c.type === 'MusicShelf');

        if (videoShelf && videoShelf.contents) {
          for (const item of videoShelf.contents) {
            const id = item.id;
            if (!id) continue;

            const title =
              typeof item.title === 'string'
                ? item.title
                : (item.title?.text || 'Unknown Music Video');

            // Strictly filter out TV episodes and non-music content
            if (/(episode|ep\s*\d+|full\s*movie|serial|season\s*\d+|news|talk\s*show)/i.test(title)) {
              continue;
            }

            const duration = item.duration?.seconds || 0;
            if (duration > 900 || duration < 30) continue; // Must be between 30s and 15 mins

            let artist = 'Various Artists';
            const flexCol1 = item.flex_columns?.[1]?.title?.text;
            if (flexCol1) {
              const parts = flexCol1.split('•').map((p: string) => p.trim());
              if (parts.length > 0 && parts[0]) artist = parts[0];
            }

            let thumb = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
            const rawThumb = item.thumbnail?.contents?.[0]?.url;
            if (rawThumb && rawThumb.includes('googleusercontent.com')) {
              thumb = rawThumb.replace(/=w\d+-h\d+.*$/, '=w1200-h1200-l90-rj');
            }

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
      }

      return results;
    } catch (err: any) {
      this.logger.error(`Search error for "${query}": ${err.message}`);
      return [];
    }
  }

  /**
   * Get lyrics if available for a track
   */
  async getLyrics(videoId: string) {
    try {
      const info = await this.yt.music.getInfo(videoId);
      const lyrics = await info.getLyrics();
      if (!lyrics) {
        return { plainLyrics: null, syncedLyrics: [] };
      }
      return {
        plainLyrics: lyrics.description?.text || null,
        syncedLyrics: [],
      };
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
      coverUrl: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
      width: 1920,
      height: 1080,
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
    const mins = Math.floor(sec / 60);
    const remainder = Math.floor(sec % 60);
    return `${mins}:${remainder.toString().padStart(2, '0')}`;
  }
}
