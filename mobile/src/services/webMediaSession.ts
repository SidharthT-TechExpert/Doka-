import { Platform } from 'react-native';
import { TrackData } from '../api/client';
import { getTrackArtworkCandidates } from '../utils/artwork';

export interface WebMediaHandlers {
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeekBackward: (seconds?: number) => void;
  onSeekForward: (seconds?: number) => void;
  onSeekTo: (positionMs: number) => void;
}

let handlersRegistered = false;
let lastMetadataKey = '';
let lastPositionSyncAt = 0;
let lastSyncedPositionSec = -1;

const getId = (track: TrackData | null | undefined): string => {
  if (!track) return '';
  return track.youtubeId || (track as any).id || (track as any)._id || '';
};

export function registerWebMediaSessionHandlers(handlers: WebMediaHandlers): void {
  if (Platform.OS !== 'web' || handlersRegistered) return;
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
    return;
  }
  handlersRegistered = true;

  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler) => {
    try {
      ms.setActionHandler(action, fn);
    } catch {}
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('previoustrack', () => handlers.onPrevious());
  safeSet('nexttrack', () => handlers.onNext());
  safeSet('seekbackward', (details) => handlers.onSeekBackward(details?.seekOffset || 10));
  safeSet('seekforward', (details) => handlers.onSeekForward(details?.seekOffset || 10));
  safeSet('seekto', (details) => {
    if (typeof details?.seekTime === 'number' && isFinite(details.seekTime)) {
      handlers.onSeekTo(Math.max(0, details.seekTime * 1000));
    }
  });
}

export function formatDocumentTitleForTrack(track: TrackData | null | undefined): string {
  if (!track?.title) return 'Doga Music';
  return track.artist
    ? `${track.title} • ${track.artist} — Doga Music`
    : `${track.title} — Doga Music`;
}

export function syncWebMediaMetadata(
  track: TrackData | null | undefined,
  isPlaying: boolean,
  forceRefresh: boolean = false,
): void {
  if (Platform.OS !== 'web') return;

  if (typeof document !== 'undefined') {
    const nextDocTitle = formatDocumentTitleForTrack(track);
    if (document.title !== nextDocTitle) {
      document.title = nextDocTitle;
    }
  }

  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
    return;
  }

  const ms = navigator.mediaSession;

  if (!track) {
    lastMetadataKey = '';
    try {
      ms.metadata = null;
      ms.playbackState = 'none';
    } catch {}
    return;
  }

  const trackKey = `${getId(track)}|${track.title || ''}|${track.artist || ''}|${track.thumbnailUrl || ''}`;
  if (forceRefresh || trackKey !== lastMetadataKey) {
    lastMetadataKey = trackKey;
    try {
      if (typeof (globalThis as any).MediaMetadata !== 'undefined') {
        const seen = new Set<string>();
        const artwork: MediaImage[] = [];

        const pushArt = (urls: string[], sizes: string) => {
          for (const url of urls) {
            if (url && /^https?:\/\//i.test(url) && !seen.has(url)) {
              seen.add(url);
              artwork.push({ src: url, sizes });
              break;
            }
          }
        };

        pushArt(getTrackArtworkCandidates(track, 512), '512x512');
        pushArt(getTrackArtworkCandidates(track, 256), '256x256');
        pushArt(getTrackArtworkCandidates(track, 128), '128x128');

        ms.metadata = new MediaMetadata({
          title: track.title || 'Unknown Title',
          artist: track.artist || 'Doga Pure Audio',
          album: 'Doga Music',
          artwork,
        });
      }
    } catch {}
  }

  try {
    ms.playbackState = isPlaying ? 'playing' : 'paused';
  } catch {}
}

export function syncWebMediaPosition(positionMs: number, durationMs: number, force: boolean = false): void {
  if (Platform.OS !== 'web') return;
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
    return;
  }
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;

  const durationSec = durationMs / 1000;
  const positionSec = positionMs / 1000;
  if (!isFinite(durationSec) || durationSec <= 0 || !isFinite(positionSec) || positionSec < 0) {
    return;
  }

  const now = Date.now();
  const clampedPos = Math.min(positionSec, durationSec);
  if (!force && now - lastPositionSyncAt < 900 && Math.abs(clampedPos - lastSyncedPositionSec) < 1.5) {
    return;
  }

  lastPositionSyncAt = now;
  lastSyncedPositionSec = clampedPos;

  try {
    ms.setPositionState({
      duration: durationSec,
      playbackRate: 1,
      position: clampedPos,
    });
  } catch {}
}
