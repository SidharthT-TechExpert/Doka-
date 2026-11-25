import { TrackData } from '../api/client';

/**
 * Extract an 11-character YouTube video ID from any track property or thumbnail URL.
 */
export function extractYoutubeId(track?: Partial<TrackData> | null): string {
  if (!track) return '';
  if (track.youtubeId && track.youtubeId.length === 11) return track.youtubeId;
  if (track.id && track.id.length === 11) return track.id;
  if ((track as any).videoId && (track as any).videoId.length === 11) return (track as any).videoId;
  const match = track.thumbnailUrl?.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
  return match?.[1] || '';
}

/**
 * Returns true when a URL is a 4:3 YouTube hqdefault thumbnail (480x360 with top/bottom letterbox bars)
 * so square UI containers can slightly zoom-crop the bars out cleanly without extra HTTP 404s.
 */
export function needsLetterboxCrop(uri?: string | null): boolean {
  return !!uri && (uri.includes('/hqdefault.jpg') || uri.includes('/0.jpg'));
}

/**
 * Resize Googleusercontent / ggpht URLs to match exact UI container density (~15-40KB instead of 250KB w1200)
 * and serve fast, bar-free mqdefault.jpg for ytimg cards/rows while reserving HD tiers for large heroes.
 */
export function upscaleArtworkUrl(url?: string | null, targetSize: number = 360): string | undefined {
  if (!url) return undefined;

  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    const safeSize = Math.min(800, Math.max(180, targetSize));
    if (/=(w\d+-h\d+|s\d+)/.test(url)) {
      return url.replace(/=(w\d+-h\d+|s\d+)[^?#]*/, `=w${safeSize}-h${safeSize}-l90-rj`);
    }
    return url;
  }

  if (url.includes('ytimg.com') || url.includes('img.youtube.com')) {
    const ytMatch = url.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
    if (ytMatch?.[1]) {
      if (targetSize >= 600) return `https://i.ytimg.com/vi/${ytMatch[1]}/maxresdefault.jpg`;
      // mqdefault (320x180, ~12KB) loads 3-5x faster than hqdefault and has zero 4:3 black bars
      return `https://i.ytimg.com/vi/${ytMatch[1]}/mqdefault.jpg`;
    }
  }

  return url;
}

/**
 * Build an ordered, deduplicated list of artwork candidate URLs optimized for speed & visual quality.
 */
export function getTrackArtworkCandidates(
  track?: Partial<TrackData> | null,
  targetSize: number = 240,
  localArtworkUri?: string | null,
): string[] {
  if (!track) return [];
  const candidates: string[] = [];
  const add = (uri?: string | null) => {
    if (uri && !candidates.includes(uri)) {
      candidates.push(uri);
    }
  };

  if (localArtworkUri) {
    add(localArtworkUri);
  }

  const rawUrl = track.thumbnailUrl;
  const ytId = extractYoutubeId(track);
  const isYtImg = !!rawUrl && (rawUrl.includes('ytimg.com') || rawUrl.includes('img.youtube.com'));

  if (rawUrl && !isYtImg) {
    add(upscaleArtworkUrl(rawUrl, targetSize));
    add(rawUrl);
  }

  if (ytId) {
    if (targetSize >= 600) {
      add(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
      add(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      add(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
    } else {
      add(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
      add(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
    }
  } else if (rawUrl) {
    add(rawUrl);
  }

  return candidates;
}
