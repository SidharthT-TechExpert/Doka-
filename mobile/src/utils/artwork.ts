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
 * so square UI containers can slightly zoom-crop the bars out cleanly with zero extra HTTP 404s.
 */
export function needsLetterboxCrop(uri?: string | null): boolean {
  return !!uri && (uri.includes('/hqdefault.jpg') || uri.includes('/0.jpg'));
}

/**
 * Upgrade Googleusercontent / ggpht URLs to high-resolution square art (always 200 OK),
 * and keep ytimg URLs on reliable resolution tiers to avoid HTTP 404 stalls across grids/lists.
 */
export function upscaleArtworkUrl(url?: string | null, targetSize: number = 544): string | undefined {
  if (!url) return undefined;

  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    if (/=(w\d+-h\d+|s\d+)/.test(url)) {
      return url.replace(/=(w\d+-h\d+|s\d+)[^?#]*/, `=w${targetSize}-h${targetSize}-l90-rj`);
    }
    return url;
  }

  if (url.includes('ytimg.com') || url.includes('img.youtube.com')) {
    const ytMatch = url.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
    if (ytMatch?.[1]) {
      // Only request maxresdefault for large hero displays (>=900px); use guaranteed hqdefault for lists/cards
      const quality = targetSize >= 900 ? 'maxresdefault' : 'hqdefault';
      return `https://i.ytimg.com/vi/${ytMatch[1]}/${quality}.jpg`;
    }
  }

  return url;
}

/**
 * Build an ordered, deduplicated list of artwork candidate URLs.
 * Lists & cards (<900px) use fast, reliable URLs first to eliminate 404 stalls & blank thumbnails.
 */
export function getTrackArtworkCandidates(
  track?: Partial<TrackData> | null,
  targetSize: number = 544,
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
    if (targetSize >= 900) {
      add(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
      add(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`);
    }
    add(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
    add(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
  } else if (rawUrl) {
    add(rawUrl);
  }

  return candidates;
}
