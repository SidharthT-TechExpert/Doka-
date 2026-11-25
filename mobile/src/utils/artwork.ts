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
 * Upgrade Googleusercontent / ggpht / YouTube image URLs to high-resolution versions.
 */
export function upscaleArtworkUrl(url?: string | null, targetSize: number = 800): string | undefined {
  if (!url) return undefined;

  // Upgrade YouTube Music square artwork URLs (=w60-h60, =w120-h120, =s120, etc.)
  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    if (/=(w\d+-h\d+|s\d+)/.test(url)) {
      return url.replace(/=(w\d+-h\d+|s\d+)[^?#]*/, `=w${targetSize}-h${targetSize}-l90-rj`);
    }
    return url;
  }

  // Upgrade YouTube video thumbnails
  if (url.includes('ytimg.com') || url.includes('img.youtube.com')) {
    const ytMatch = url.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
    if (ytMatch?.[1]) {
      const quality = targetSize >= 480 ? 'maxresdefault' : 'sddefault';
      return `https://i.ytimg.com/vi/${ytMatch[1]}/${quality}.jpg`;
    }
  }

  return url;
}

/**
 * Build an ordered, deduplicated list of artwork candidate URLs from highest to lowest resolution,
 * allowing `<Image onError>` to cascade cleanly without losing artwork.
 */
export function getTrackArtworkCandidates(
  track?: Partial<TrackData> | null,
  targetSize: number = 800,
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
    // Non-ytimg (e.g., YTMusic square art on googleusercontent): upscale first, then raw URL
    add(upscaleArtworkUrl(rawUrl, targetSize));
    add(rawUrl);
  }

  if (ytId) {
    if (targetSize >= 320) {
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
