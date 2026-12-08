import { create } from 'zustand';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TrackData, MusicApi, isUploadedTrack, getUploadedTrackMediaUrl } from '../api/client';
import { AudioService } from '../services/audioService';
import { NotificationService } from '../services/notificationService';
import { DownloadService } from '../services/downloadService';
import {
  registerWebMediaSessionHandlers,
  syncWebMediaMetadata,
  syncWebMediaPosition,
} from '../services/webMediaSession';

const STORAGE_KEY_LIKED_TRACKS = '@doka_liked_tracks_v2';
const STORAGE_KEY_LIKED_SORT = '@doka_liked_sort_mode_v1';
const STORAGE_KEY_LAST_PLAYBACK = '@doka_last_playback_v1';
const STORAGE_KEY_RECENT_TRACKS = '@doka_recent_tracks_v1';

let lastPersistTick = 0;

const persistLastPlayback = (
  track: TrackData | null,
  queue: TrackData[],
  currentIndex: number,
  positionMs: number,
  durationMs: number,
) => {
  if (!track) return;
  try {
    AsyncStorage.setItem(
      STORAGE_KEY_LAST_PLAYBACK,
      JSON.stringify({
        currentTrack: track,
        queue: queue.slice(0, 60),
        currentIndex,
        positionMs: Math.max(0, positionMs || 0),
        durationMs: Math.max(0, durationMs || (track.duration ? track.duration * 1000 : 0)),
        savedAt: Date.now(),
      }),
    ).catch(() => {});
  } catch {}
};

interface PlayerState {
  currentTrack: TrackData | null;
  queue: TrackData[];
  originalQueue: TrackData[];
  currentIndex: number;
  recentTracks: TrackData[];
  isPlaying: boolean;
  isLoading: boolean;
  positionMs: number;
  durationMs: number;
  isFullScreen: boolean;
  isShuffled: boolean;
  repeatMode: 'off' | 'all' | 'one';
  likedTrackIds: string[];
  likedTracks: TrackData[];
  likedSortMode: 'lifo' | 'fifo' | 'custom' | 'title';

  // Volume & Audio Controls
  volume: number;
  isMuted: boolean;
  prevVolume: number;

  // Sleep Timer
  sleepTimerType: 'duration' | 'end_of_song' | null;
  sleepTimerEndsAt: number | null;
  sleepTimerRemainingSeconds: number | null;
  sleepTimerTotalSeconds: number | null;

  // Actions
  playTrack: (track: TrackData, newQueue?: TrackData[], startPositionMs?: number) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: (isManual?: boolean | any) => Promise<void>;
  previousTrack: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  seekForward: (seconds?: number) => Promise<void>;
  seekBackward: (seconds?: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  toggleMute: () => Promise<void>;
  setFullScreen: (open: boolean) => void;
  toggleLike: (trackOrId: TrackData | string) => void;
  setLikedTracks: (tracks: TrackData[]) => void;
  setLikedSortMode: (mode: 'lifo' | 'fifo' | 'custom' | 'title') => void;
  getSortedLikedTracks: (overrideMode?: 'lifo' | 'fifo' | 'custom' | 'title') => TrackData[];
  clearLikedTracks: () => void;
  toggleShuffle: () => void;
  shufflePlay: (tracks: TrackData[], startIndex?: number) => Promise<void>;
  toggleRepeat: () => void;
  setSleepTimer: (type: 'duration' | 'end_of_song', minutes?: number) => void;
  extendSleepTimer: (extraMinutes: number) => void;
  clearSleepTimer: () => void;
  playNext: (track: TrackData) => void;
  addToQueue: (track: TrackData) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  moveUpcomingTrackToTop: (trackOrIndex: number | TrackData | string) => void;
  removeUpcomingTrack: (trackOrIndex: number | TrackData | string) => void;
  reorderUpcomingTrack: (upcomingIndex: number, direction: 'up' | 'down') => void;
  reorderUpcomingTrackRange: (fromUpcomingIdx: number, toUpcomingIdx: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  startMix: (track: TrackData) => Promise<void>;
  updatePlaybackStatus: (position: number, duration: number, isPlaying: boolean, didJustFinish?: boolean) => void;
}

// Global request sequence to cancel stale playback requests during rapid track switching
let activePlaybackRequestId = 0;
let lastAutoAdvanceTime = 0;
let sleepTimerInterval: any = null;

export const getTrackIdentifier = (t: TrackData | null | undefined): string => {
  if (!t) return '';
  return (
    t.youtubeId ||
    (t.id && t.id.length === 11 ? t.id : '') ||
    (t as any).id ||
    (t as any)._id ||
    ''
  );
};

export const getTrackIndex = (queue: TrackData[], track: TrackData | null | undefined): number => {
  if (!track || !queue || queue.length === 0) return -1;
  const targetId = getTrackIdentifier(track);
  if (!targetId) return -1;
  return queue.findIndex((t) => getTrackIdentifier(t) === targetId);
};

const prefetchNextTrack = (queue: TrackData[], currentTrackId: string) => {
  try {
    if (!queue || queue.length === 0) return;
    const curIdx = queue.findIndex(
      (t) => (t.youtubeId || (t as any).id) === currentTrackId,
    );
    if (curIdx >= 0 && curIdx < queue.length - 1) {
      const next = queue[curIdx + 1];
      const nextId = next.youtubeId || (next as any).id;
      if (nextId && !isUploadedTrack(next) && !DownloadService.isDownloaded(nextId)) {
        // Pre-warm client direct YouTube URL into memory first (guarantees authentic audio)
        MusicApi.getDirectAudioUrl(nextId).catch(() => {
          MusicApi.getStreamUrl(nextId, next.duration).catch(() => {});
        });
      }
    }
  } catch {}
};

const shuffleArray = <T,>(array: T[], avoidFirstId?: string): T[] => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && avoidFirstId && getTrackIdentifier(arr[0] as any) === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (arr.length - 1));
    [arr[0], arr[swapIdx]] = [arr[swapIdx], arr[0]];
  }
  return arr;
};

export const usePlayerStore = create<PlayerState>((set, get) => {
  // Dismiss any lingering legacy text notifications so native MediaStyle notification displays cleanly
  NotificationService.dismiss().catch(() => {});

  // Hook up AudioService playback listener
  AudioService.setOnStatusUpdate((status) => {
    if (status.isLoaded) {
      get().updatePlaybackStatus(
        status.positionMillis,
        status.durationMillis || 0,
        status.isPlaying,
        status.didJustFinish,
      );
    }
  });

  // Hook up lockscreen & remote audio listeners
  AudioService.setRemoteListeners({
    onPlay: () => get().togglePlayPause(),
    onPause: () => get().togglePlayPause(),
    onNext: () => get().nextTrack(true),
    onPrevious: () => get().previousTrack(),
  });

  // Hook up desktop/laptop browser Web Media Session controls & metadata
  registerWebMediaSessionHandlers({
    onPlay: () => {
      if (!get().isPlaying) get().togglePlayPause();
    },
    onPause: () => {
      if (get().isPlaying) get().togglePlayPause();
    },
    onNext: () => get().nextTrack(true),
    onPrevious: () => get().previousTrack(),
    onSeekBackward: (seconds) => get().seekBackward(seconds),
    onSeekForward: (seconds) => get().seekForward(seconds),
    onSeekTo: (ms) => get().seekTo(ms),
  });

  const recoveryAttempts: Record<string, number> = {};

  // Auto-recovery for playback errors (ExoPlayer 403, broken streams, network drops)
  AudioService.setOnPlaybackError(async (error) => {
    console.warn('[PlayerStore] Playback error encountered, initiating auto-recovery:', error);
    const { currentTrack, repeatMode, positionMs } = get();
    if (!currentTrack) return;
    const trackId = getTrackIdentifier(currentTrack);
    if (!trackId) return;

    const count = (recoveryAttempts[trackId] || 0) + 1;
    recoveryAttempts[trackId] = count;

    if (Object.keys(recoveryAttempts).length > 20) {
      delete recoveryAttempts[Object.keys(recoveryAttempts)[0]];
    }

    const resumePosMs = positionMs > 0 ? positionMs : 0;

    if (count === 1) {
      // 1. First fallback on native: direct fresh YouTube audio stream via expo-av (resumes from current position)
      try {
        const directUrl = await MusicApi.getDirectAudioUrl(trackId, true, currentTrack.duration);
        if (directUrl) {
          console.log('[PlayerStore] Auto-recovery attempt 1 via expo-av with direct stream');
          await AudioService.playWithExpoAv(directUrl, currentTrack, undefined, repeatMode, resumePosMs);
          set({ isPlaying: true, isLoading: false });
          return;
        }
      } catch (expoErr) {
        console.warn('[PlayerStore] Auto-recovery direct attempt failed:', expoErr);
      }
    }

    if (count <= 2) {
      // 2. Second fallback: backend proxy stream with explicit track duration
      try {
        const proxyUrl = MusicApi.getProxyStreamUrl(trackId, currentTrack.duration);
        console.log('[PlayerStore] Auto-recovery attempt 2 via backend proxy:', proxyUrl);
        await AudioService.playStream(proxyUrl, currentTrack, undefined, repeatMode, resumePosMs);
        set({ isPlaying: true, isLoading: false });
        return;
      } catch (proxyErr) {
        console.warn('[PlayerStore] Auto-recovery proxy attempt failed:', proxyErr);
      }

      // 3. Web / Native WebView fallback: official YouTube embed player
      if (Platform.OS === 'web' && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
        try {
          await AudioService.playYouTubeWebFallback(trackId, repeatMode, resumePosMs);
          set({ isPlaying: true, isLoading: false });
          return;
        } catch (webYtErr) {
          console.warn('[PlayerStore] Auto-recovery YouTube web fallback failed:', webYtErr);
        }
      } else if (Platform.OS !== 'web' && AudioService.hasNativeYouTubeFallback() && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
        try {
          await AudioService.playNativeYouTubeFallback(trackId, repeatMode, resumePosMs);
          set({ isPlaying: true, isLoading: false });
          return;
        } catch (nativeYtErr) {
          console.warn('[PlayerStore] Auto-recovery native YouTube fallback failed:', nativeYtErr);
        }
      }
    }

    console.warn(`[PlayerStore] Max auto-recovery attempts reached for ${trackId}. Cleanly halting.`);
    set({ isPlaying: false, isLoading: false });
  });

  return {
    currentTrack: null,
    queue: [],
    originalQueue: [],
    currentIndex: -1,
    recentTracks: [],
    isPlaying: false,
    isLoading: false,
    positionMs: 0,
    durationMs: 0,
    isFullScreen: false,
    isShuffled: false,
    repeatMode: 'off',
    likedTrackIds: [],
    likedTracks: [],
    likedSortMode: 'lifo',
    volume: 1.0,
    isMuted: false,
    prevVolume: 1.0,
    sleepTimerType: null,
    sleepTimerEndsAt: null,
    sleepTimerRemainingSeconds: null,
    sleepTimerTotalSeconds: null,

    playTrack: async (track: TrackData, newQueue?: TrackData[], startPositionMs: number = 0) => {
      const requestId = ++activePlaybackRequestId;
      const state = get();
      const trackId = getTrackIdentifier(track);

      let queue: TrackData[];
      let originalQueue = state.originalQueue;

      if (newQueue && newQueue.length > 0 && newQueue !== state.queue) {
        originalQueue = [...newQueue];
        if (state.isShuffled && newQueue.length > 1) {
          // Keep currently selected track at head, shuffle the rest with Fisher-Yates
          const others = newQueue.filter((t) => getTrackIdentifier(t) !== trackId);
          queue = [track, ...shuffleArray(others)];
        } else {
          queue = [...newQueue];
        }
      } else {
        queue = state.queue.length > 0 ? [...state.queue] : [track];
        if (!originalQueue || originalQueue.length === 0) {
          originalQueue = [...queue];
        }
      }

      const prevCurIdx = state.currentTrack ? getTrackIndex(queue, state.currentTrack) : -1;
      let index = getTrackIndex(queue, track);
      if (index < 0) index = 0;

      // When Shuffle is active and advancing forward in the queue, freshly shuffle all upcoming tracks after the new current track
      if (
        (!newQueue || newQueue === state.queue) &&
        state.isShuffled &&
        prevCurIdx >= 0 &&
        index > prevCurIdx &&
        index < queue.length - 2
      ) {
        const remaining = queue.slice(index + 1);
        const prevUpcomingFirstId = getTrackIdentifier(remaining[0]);
        queue = [...queue.slice(0, index + 1), ...shuffleArray(remaining, prevUpcomingFirstId)];
      }

      // Update recentTracks history (deduplicated, newest first)
      const updatedRecent = [
        track,
        ...(state.recentTracks || []).filter((t) => getTrackIdentifier(t) !== trackId),
      ].slice(0, 20);
      AsyncStorage.setItem(STORAGE_KEY_RECENT_TRACKS, JSON.stringify(updatedRecent)).catch(() => {});

      const initDurMs = track.duration ? track.duration * 1000 : 0;
      const resumeMs = startPositionMs > 0 ? startPositionMs : 0;

      // 1. Immediately update UI state on the exact millisecond of the tap (0ms visual feedback)
      set({
        currentTrack: track,
        queue,
        originalQueue,
        currentIndex: index,
        recentTracks: updatedRecent,
        isLoading: true,
        isPlaying: false,
        positionMs: resumeMs,
        durationMs: initDurMs,
      });
      syncWebMediaMetadata(track, false, true);
      persistLastPlayback(track, queue, index, resumeMs, initDurMs);

      const markTrackStarted = () => {
        set({ isPlaying: true, isLoading: false });
        syncWebMediaMetadata(track, true);
        syncWebMediaPosition(resumeMs, initDurMs, true);
        MusicApi.logPlay(trackId);
        prefetchNextTrack(queue, trackId);
      };

      // 2. Stop existing audio immediately to prevent overlap and invalidate in-flight operations
      await AudioService.stop();
      if (requestId !== activePlaybackRequestId) return;

      // Determine upcoming track for notification and prefetching
      let upcomingTrack: TrackData | null = null;
      if (state.repeatMode === 'one') {
        upcomingTrack = track;
      } else if (index < queue.length - 1) {
        upcomingTrack = queue[index + 1];
      } else if (queue.length > 1) {
        upcomingTrack = queue[0];
      } else {
        upcomingTrack = track;
      }

      try {
        // Tier 0: Direct offline local storage playback (self-heals incomplete/corrupt long-track downloads)
        const localUri = await DownloadService.verifyOrPurgeCorruptLocal(trackId, track.duration);
        if (localUri) {
          if (requestId !== activePlaybackRequestId) return;
          console.log('[Player] Playing from offline local storage:', localUri);
          await AudioService.playStream(localUri, track, upcomingTrack, state.repeatMode, resumeMs);
          if (requestId !== activePlaybackRequestId) return;
          markTrackStarted();
          return;
        }

        // Tier 0b: Direct database media streaming for uploaded audio/video tracks
        if (isUploadedTrack(track)) {
          if (requestId !== activePlaybackRequestId) return;
          const uploadedUrl = getUploadedTrackMediaUrl(track);
          console.log('[Player] Playing uploaded track from database:', uploadedUrl);
          await AudioService.playStream(uploadedUrl, track, upcomingTrack, state.repeatMode, resumeMs);
          if (requestId !== activePlaybackRequestId) return;
          markTrackStarted();
          return;
        }

        // Tier 0c: For long (>15m) study sessions / mixes:
        // - On Web: immediately launch preloaded YouTube Web Player inside user-gesture window
        // - On Native: immediately resolve device-direct YouTube audio URL before EC2 CDN
        const isLongMix = Boolean(track.duration && track.duration > 900);
        if (isLongMix && Platform.OS === 'web' && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
          try {
            if (requestId !== activePlaybackRequestId) return;
            console.log('[Player] Fast-path YouTube Web Player for long study/mix track:', trackId);
            await AudioService.playYouTubeWebFallback(trackId, state.repeatMode, resumeMs);
            if (requestId !== activePlaybackRequestId) return;
            markTrackStarted();
            return;
          } catch (webLongErr) {
            console.warn('[Player] Fast-path YouTube Web Player failed, trying stream tiers:', webLongErr);
          }
        }

        let triedDirectFirst = false;
        if (isLongMix && Platform.OS !== 'web') {
          if (AudioService.hasNativeYouTubeFallback() && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
            try {
              if (requestId !== activePlaybackRequestId) return;
              console.log('[Player] Fast-path Native YouTube Player for long track:', trackId);
              await AudioService.playNativeYouTubeFallback(trackId, state.repeatMode, resumeMs);
              if (requestId !== activePlaybackRequestId) return;
              markTrackStarted();
              return;
            } catch (nativeLongErr) {
              console.warn('[Player] Native YouTube fallback failed, trying stream tiers:', nativeLongErr);
            }
          }

          triedDirectFirst = true;
          try {
            if (requestId !== activePlaybackRequestId) return;
            const fastDirectUrl = await MusicApi.getDirectAudioUrl(trackId, false, track.duration);
            if (fastDirectUrl && requestId === activePlaybackRequestId) {
              console.log('[Player] Fast-path direct YouTube stream for long track:', trackId);
              await AudioService.playStream(fastDirectUrl, track, upcomingTrack, state.repeatMode, resumeMs);
              if (requestId !== activePlaybackRequestId) return;
              markTrackStarted();
              return;
            }
          } catch (fastDirectErr) {
            console.warn('[Player] Long-track fast direct stream failed, falling back:', fastDirectErr);
          }
        }

        // Tier 1: Verified High-Speed CDN Stream (with multi-tier fallback & smart matcher)
        let streamInfo: { url: string; bitrate?: number; duration?: number } | null = null;
        try {
          if (requestId !== activePlaybackRequestId) return;
          const candidate = await MusicApi.getStreamUrl(trackId, track.duration);
          const durDiff =
            track.duration && track.duration > 0 && candidate?.duration && candidate.duration > 0
              ? track.duration - candidate.duration
              : 0;
          if (candidate?.url?.includes('googlevideo.com')) {
            console.warn('[Player] Skipping EC2 IP-locked GoogleVideo URL from Tier 1');
          } else if (durDiff <= 95 && durDiff >= -120) {
            streamInfo = candidate;
          } else {
            console.warn(
              `[Player] Rejected mismatched backend stream (${candidate?.duration}s vs track ${track.duration}s)`,
            );
          }
        } catch (streamWithDurErr) {
          console.warn('[Player] Backend stream resolution with duration failed:', streamWithDurErr);
        }

        // Tier 1b: Retry without duration restriction ONLY for short teasers / clips (<= 90s)
        // Never bypass duration checks for full tracks, or unrelated CDN songs can match!
        if (!streamInfo?.url && (!track.duration || track.duration <= 90)) {
          try {
            if (requestId !== activePlaybackRequestId) return;
            streamInfo = await MusicApi.getStreamUrl(trackId);
          } catch (streamNoDurErr) {
            console.warn('[Player] Backend stream resolution without duration failed:', streamNoDurErr);
          }
        }

        if (streamInfo?.url) {
          if (requestId !== activePlaybackRequestId) return;
          console.log('[Player] Playing verified backend CDN stream:', streamInfo.url);
          try {
            await AudioService.playStream(streamInfo.url, track, upcomingTrack, state.repeatMode, resumeMs);
            if (requestId !== activePlaybackRequestId) return;
            markTrackStarted();
            return;
          } catch (play320Err) {
            // Low internet fallback: try 160kbps stream which buffers twice as fast!
            const lowBandwidthUrl = streamInfo.url.replace('_320.mp4', '_160.mp4').replace('_320.m4a', '_160.m4a');
            if (lowBandwidthUrl !== streamInfo.url) {
              console.log('[Player] Falling back to low-bandwidth 160kbps stream:', lowBandwidthUrl);
              await AudioService.playStream(lowBandwidthUrl, track, upcomingTrack, state.repeatMode, resumeMs);
              if (requestId !== activePlaybackRequestId) return;
              markTrackStarted();
              return;
            }
          }
        }

        // Tier 2: Client Direct Resolution (100% authentic original YouTube audio directly on device, zero bot block on mobile IP)
        if (!triedDirectFirst && Platform.OS !== 'web') {
          try {
            if (requestId !== activePlaybackRequestId) return;
            const directUrl = await MusicApi.getDirectAudioUrl(trackId, false, track.duration);
            if (directUrl) {
              if (requestId !== activePlaybackRequestId) return;
              console.log('[Player] Playing authentic client direct stream:', directUrl);
              try {
                await AudioService.playStream(directUrl, track, upcomingTrack, state.repeatMode, resumeMs);
                if (requestId !== activePlaybackRequestId) return;
                markTrackStarted();
                return;
              } catch (playErr) {
                console.warn('[Player] Direct stream playback failed, retrying with fresh token:', playErr);
                const freshUrl = await MusicApi.getDirectAudioUrl(trackId, true, track.duration);
                if (freshUrl && requestId === activePlaybackRequestId) {
                  await AudioService.playStream(freshUrl, track, upcomingTrack, state.repeatMode, resumeMs);
                  if (requestId !== activePlaybackRequestId) return;
                  markTrackStarted();
                  return;
                }
              }
            }
          } catch (directErr) {
            console.warn('[Player] Client direct stream resolution failed, attempting smart/proxy fallback:', directErr);
          }
        }

        // Tier 2b: Smart Matcher fallback for short video edits/promos/teasers only (<= 90s)
        if ((!track.duration || track.duration <= 90) && track.title) {
          try {
            if (requestId !== activePlaybackRequestId) return;
            const cleanTitle = track.title.split(/\||\s*[\u2013\u2014-]\s*|:\s*|•/)[0].trim();
            if (cleanTitle && cleanTitle.length >= 2) {
              console.log(`[Player] Attempting smart match for "${cleanTitle}"...`);
              const searchResults = await MusicApi.search(cleanTitle);
              if (searchResults && searchResults.length > 0) {
                const normClean = cleanTitle.toLowerCase();
                const matched = searchResults.find(
                  (t) =>
                    (t.youtubeId || (t as any).id) !== trackId &&
                    (t.title || '').toLowerCase().includes(normClean),
                );
                if (matched) {
                  const altId = matched.youtubeId || (matched as any).id;
                  if (altId) {
                    console.log(`[Player] Smart match found official track ${altId} (${matched.title})`);
                    const altStream = await MusicApi.getStreamUrl(altId);
                    if (altStream?.url && requestId === activePlaybackRequestId) {
                      await AudioService.playStream(altStream.url, track, upcomingTrack, state.repeatMode, resumeMs);
                      if (requestId !== activePlaybackRequestId) return;
                      markTrackStarted();
                      return;
                    }
                  }
                }
              }
            }
          } catch (smartErr) {
            console.warn('[Player] Smart match fallback error:', smartErr);
          }
        }

        // Tier 3: High-speed authentic stream proxy (skip proxy on Web after Tier 1 failed if not needed; fall back to YouTube Web Player)
        if (Platform.OS === 'web' && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
          try {
            if (requestId !== activePlaybackRequestId) return;
            console.log('[Player] Using YouTube Web Player for non-CDN track:', trackId);
            await AudioService.playYouTubeWebFallback(trackId, state.repeatMode, resumeMs);
            if (requestId !== activePlaybackRequestId) return;
            markTrackStarted();
            return;
          } catch (webErr) {
            console.warn('[Player] YouTube Web Player fallback failed, trying proxy:', webErr);
          }
        }

        try {
          if (requestId !== activePlaybackRequestId) return;
          const proxyUrl = MusicApi.getProxyStreamUrl(trackId, track.duration);
          console.log('[Player] Playing via proxy stream:', proxyUrl);
          await AudioService.playStream(proxyUrl, track, upcomingTrack, state.repeatMode, resumeMs);
          if (requestId !== activePlaybackRequestId) return;
          markTrackStarted();
          return;
        } catch (proxyErr) {
          console.warn('[Player] Proxy streaming failed:', proxyErr);
          if (Platform.OS !== 'web' && AudioService.hasNativeYouTubeFallback() && /^[a-zA-Z0-9_-]{11}$/.test(trackId)) {
            if (requestId !== activePlaybackRequestId) return;
            console.log('[Player] Falling back to Native YouTube WebView Player:', trackId);
            await AudioService.playNativeYouTubeFallback(trackId, state.repeatMode, resumeMs);
            if (requestId !== activePlaybackRequestId) return;
            markTrackStarted();
            return;
          }
          throw proxyErr;
        }
      } catch (err: any) {
        if (requestId !== activePlaybackRequestId) return;
        console.error('All playback strategies failed:', err?.message || err);
        set({ isLoading: false, isPlaying: false });
        syncWebMediaMetadata(track, false);
      }
    },

    togglePlayPause: async () => {
      const { isPlaying, currentTrack, queue, positionMs, durationMs, currentIndex, playTrack } = get();
      if (!currentTrack) return;

      if (isPlaying) {
        await AudioService.pause();
        set({ isPlaying: false });
        syncWebMediaMetadata(currentTrack, false);
        persistLastPlayback(currentTrack, queue, currentIndex, positionMs, durationMs);
      } else {
        // If track was restored from storage and AudioService hasn't loaded its stream yet, load & resume!
        if (!AudioService.hasLoadedTrack()) {
          await playTrack(currentTrack, undefined, positionMs);
          return;
        }
        try {
          await AudioService.resume();
          set({ isPlaying: true });
          syncWebMediaMetadata(currentTrack, true);
          syncWebMediaPosition(positionMs, durationMs, true);
        } catch {
          // If resuming failed because stream wasn't loaded into native player, trigger playTrack!
          await playTrack(currentTrack, undefined, positionMs);
        }
      }
    },

    nextTrack: async (isManual?: boolean | any) => {
      const manual = isManual === false ? false : true;
      const { queue, originalQueue, currentTrack, isShuffled, repeatMode, playTrack } = get();
      if (!queue || queue.length === 0) return;

      // Always reset position to 0 immediately so UI and player start clean from 0:00
      set({ positionMs: 0 });

      // When repeat-one is on:
      // If song naturally ended (auto advance), repeat the same track
      // If user tapped Skip Next (manual), advance to the next track in queue!
      if (repeatMode === 'one' && !manual && currentTrack) {
        return playTrack(currentTrack);
      }

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = 0;

      const nextIndex = curIdx + 1;
      if (nextIndex < queue.length) {
        await playTrack(queue[nextIndex]);
      } else if (repeatMode === 'all' || (manual && queue.length > 1)) {
        if (isShuffled && queue.length > 1) {
          const curId = getTrackIdentifier(currentTrack);
          const sourceTracks = originalQueue && originalQueue.length > 1 ? originalQueue : queue;
          const freshlyShuffled = shuffleArray(sourceTracks, curId);
          set({ queue: freshlyShuffled, currentIndex: 0 });
          await playTrack(freshlyShuffled[0]);
        } else {
          await playTrack(queue[0]);
        }
      } else {
        // Infinite auto-mix: smoothly fetch related songs when queue reaches end
        try {
          const trackId = getTrackIdentifier(currentTrack);
          if (trackId) {
            const related = await MusicApi.getRelatedTracks(trackId);
            const filtered = related.filter((t) => getTrackIdentifier(t) !== trackId);
            if (filtered.length > 0) {
              const orderedNext = isShuffled ? shuffleArray(filtered) : filtered;
              const newQueue = [...queue, ...orderedNext];
              const baseOriginal = originalQueue && originalQueue.length > 0 ? originalQueue : queue;
              set({ queue: newQueue, originalQueue: [...baseOriginal, ...filtered] });
              await playTrack(orderedNext[0]);
              return;
            }
          }
        } catch {}
        // Fallback: Repeat is OFF and playlist finished: pause cleanly at end
        await AudioService.pause();
        set({ isPlaying: false, positionMs: 0 });
        syncWebMediaMetadata(currentTrack, false);
      }
    },

    previousTrack: async () => {
      const { queue, currentTrack, positionMs, playTrack, seekTo, repeatMode } = get();
      if (!queue || queue.length === 0) return;

      // Always reset position to 0 immediately so UI and player start clean from 0:00
      set({ positionMs: 0 });

      // If already playing more than 3s, restart current song
      if (positionMs > 3000) {
        return seekTo(0);
      }

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = 0;

      const prevIndex = curIdx - 1;
      if (prevIndex >= 0) {
        await playTrack(queue[prevIndex]);
      } else if (repeatMode === 'all' && queue.length > 1) {
        await playTrack(queue[queue.length - 1]);
      } else {
        await seekTo(0);
      }
    },

    seekTo: async (ms: number) => {
      const safeMs = typeof ms === 'number' && !isNaN(ms) && isFinite(ms) ? Math.max(0, ms) : 0;
      set({ positionMs: safeMs });
      const st = get();
      syncWebMediaPosition(safeMs, st.durationMs, true);
      if (st.currentTrack) {
        persistLastPlayback(st.currentTrack, st.queue, st.currentIndex, safeMs, st.durationMs);
      }
      await AudioService.seekTo(safeMs);
    },

    seekForward: async (seconds: number = 10) => {
      const { positionMs, durationMs, seekTo } = get();
      const currentPos = typeof positionMs === 'number' && !isNaN(positionMs) && isFinite(positionMs) ? positionMs : 0;
      const currentDur = typeof durationMs === 'number' && !isNaN(durationMs) && isFinite(durationMs) ? durationMs : 0;
      const target = currentDur > 0 ? Math.min(currentPos + seconds * 1000, currentDur) : currentPos + seconds * 1000;
      await seekTo(target);
    },

    seekBackward: async (seconds: number = 10) => {
      const { positionMs, seekTo } = get();
      const currentPos = typeof positionMs === 'number' && !isNaN(positionMs) && isFinite(positionMs) ? positionMs : 0;
      const target = Math.max(0, currentPos - seconds * 1000);
      await seekTo(target);
    },

    setVolume: async (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume));
      set({ volume: clamped, isMuted: clamped === 0 });
      await AudioService.setVolume(clamped);
    },

    toggleMute: async () => {
      const { volume, isMuted, prevVolume, setVolume } = get();
      if (isMuted || volume === 0) {
        const restoreVol = prevVolume > 0 ? prevVolume : 0.8;
        await setVolume(restoreVol);
      } else {
        set({ prevVolume: volume });
        await setVolume(0);
      }
    },

    setFullScreen: (open: boolean) => {
      set({ isFullScreen: open });
    },

    toggleLike: (trackOrId: TrackData | string) => {
      const { likedTrackIds, likedTracks, queue, currentTrack } = get();
      const targetId = typeof trackOrId === 'string' ? trackOrId : getTrackIdentifier(trackOrId);
      if (!targetId) return;

      const isLiked = likedTrackIds.includes(targetId);
      if (isLiked) {
        const newIds = likedTrackIds.filter((id) => id !== targetId);
        const newTracks = likedTracks.filter((t) => getTrackIdentifier(t) !== targetId);
        set({ likedTrackIds: newIds, likedTracks: newTracks });
        AsyncStorage.setItem(STORAGE_KEY_LIKED_TRACKS, JSON.stringify(newTracks)).catch(() => {});
      } else {
        let trackObj: TrackData | undefined;
        if (typeof trackOrId !== 'string') {
          trackObj = trackOrId;
        } else {
          trackObj =
            (currentTrack && getTrackIdentifier(currentTrack) === targetId ? currentTrack : undefined) ||
            queue.find((t) => getTrackIdentifier(t) === targetId) ||
            DownloadService.getAllDownloadedTracks().find((t) => getTrackIdentifier(t) === targetId) ||
            {
              youtubeId: targetId,
              title: 'Liked Song',
              artist: 'Unknown Artist',
              duration: 0,
              durationFormatted: '',
              thumbnailUrl: `https://i.ytimg.com/vi/${targetId}/mqdefault.jpg`,
            };
        }
        const newIds = [targetId, ...likedTrackIds.filter((id) => id !== targetId)];
        const newTracks = [trackObj, ...likedTracks.filter((t) => getTrackIdentifier(t) !== targetId)];
        set({ likedTrackIds: newIds, likedTracks: newTracks });
        AsyncStorage.setItem(STORAGE_KEY_LIKED_TRACKS, JSON.stringify(newTracks)).catch(() => {});
      }
    },

    setLikedTracks: (tracks: TrackData[]) => {
      const newIds = tracks
        .map((t) => getTrackIdentifier(t))
        .filter(Boolean);
      set({ likedTracks: tracks, likedTrackIds: newIds, likedSortMode: 'custom' });
      AsyncStorage.setItem(STORAGE_KEY_LIKED_TRACKS, JSON.stringify(tracks)).catch(() => {});
      AsyncStorage.setItem(STORAGE_KEY_LIKED_SORT, 'custom').catch(() => {});
    },

    setLikedSortMode: (mode: 'lifo' | 'fifo' | 'custom' | 'title') => {
      set({ likedSortMode: mode });
      AsyncStorage.setItem(STORAGE_KEY_LIKED_SORT, mode).catch(() => {});
    },

    getSortedLikedTracks: (overrideMode?: 'lifo' | 'fifo' | 'custom' | 'title') => {
      const mode = overrideMode || get().likedSortMode;
      const tracks = [...get().likedTracks];
      if (mode === 'fifo') {
        // First In, First Out (Oldest liked first: reverse of the prepended list)
        return tracks.reverse();
      }
      if (mode === 'title') {
        return tracks.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      }
      // 'lifo' (Most recently liked first) or 'custom' (manual drag order)
      return tracks;
    },

    clearLikedTracks: () => {
      set({ likedTrackIds: [], likedTracks: [] });
      AsyncStorage.removeItem(STORAGE_KEY_LIKED_TRACKS).catch(() => {});
    },

    toggleShuffle: () => {
      const { isShuffled, queue, originalQueue, currentTrack } = get();
      const nextShuffled = !isShuffled;

      if (nextShuffled) {
        // Turning shuffle ON:
        const baseQueue = originalQueue && originalQueue.length > 0 ? originalQueue : [...queue];
        if (!currentTrack || baseQueue.length <= 1) {
          set({ isShuffled: true, originalQueue: baseQueue });
          return;
        }

        const currentId = getTrackIdentifier(currentTrack);
        const others = baseQueue.filter((t) => getTrackIdentifier(t) !== currentId);
        const shuffled = [currentTrack, ...shuffleArray(others)];
        set({
          isShuffled: true,
          originalQueue: baseQueue,
          queue: shuffled,
          currentIndex: 0,
        });
      } else {
        // Turning shuffle OFF:
        const restoredQueue = originalQueue && originalQueue.length > 0 ? [...originalQueue] : [...queue];
        let restoredIndex = getTrackIndex(restoredQueue, currentTrack);
        if (restoredIndex < 0) restoredIndex = 0;

        set({
          isShuffled: false,
          queue: restoredQueue,
          currentIndex: restoredIndex,
        });
      }
    },

    shufflePlay: async (tracks: TrackData[], startIndex?: number) => {
      if (!tracks || tracks.length === 0) return;
      const original = [...tracks];
      let selectedTrack: TrackData;
      let others: TrackData[];

      if (typeof startIndex === 'number' && startIndex >= 0 && startIndex < tracks.length) {
        selectedTrack = tracks[startIndex];
        const targetId = getTrackIdentifier(selectedTrack);
        others = tracks.filter((t) => getTrackIdentifier(t) !== targetId);
      } else {
        const randIdx = Math.floor(Math.random() * tracks.length);
        selectedTrack = tracks[randIdx];
        const targetId = getTrackIdentifier(selectedTrack);
        others = tracks.filter((t) => getTrackIdentifier(t) !== targetId);
      }

      // High-entropy Fisher-Yates randomized queue
      const shuffledOthers = shuffleArray(others);
      const shuffledQueue = [selectedTrack, ...shuffledOthers];

      set({
        isShuffled: true,
        originalQueue: original,
        queue: shuffledQueue,
        currentIndex: 0,
      });

      await get().playTrack(selectedTrack);
    },

    toggleRepeat: () => {
      const modes: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
      const nextMode = modes[(modes.indexOf(get().repeatMode) + 1) % modes.length];
      set({ repeatMode: nextMode });
      AudioService.setRepeatMode(nextMode);
    },

    setSleepTimer: (type: 'duration' | 'end_of_song', minutes?: number) => {
      if (sleepTimerInterval) {
        clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
      }

      if (type === 'end_of_song') {
        set({
          sleepTimerType: 'end_of_song',
          sleepTimerEndsAt: null,
          sleepTimerRemainingSeconds: null,
          sleepTimerTotalSeconds: null,
        });
        return;
      }

      const durationMinutes = minutes || 15;
      const totalSec = Math.round(durationMinutes * 60);
      const endsAt = Date.now() + totalSec * 1000;
      set({
        sleepTimerType: 'duration',
        sleepTimerEndsAt: endsAt,
        sleepTimerRemainingSeconds: totalSec,
        sleepTimerTotalSeconds: totalSec,
      });

      sleepTimerInterval = setInterval(() => {
        const remaining = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
        if (remaining <= 0) {
          if (sleepTimerInterval) {
            clearInterval(sleepTimerInterval);
            sleepTimerInterval = null;
          }
          AudioService.pause();
          set({
            isPlaying: false,
            sleepTimerType: null,
            sleepTimerEndsAt: null,
            sleepTimerRemainingSeconds: null,
            sleepTimerTotalSeconds: null,
          });
        } else {
          set({ sleepTimerRemainingSeconds: remaining });
        }
      }, 1000);
    },

    extendSleepTimer: (extraMinutes: number) => {
      const state = get();
      if (state.sleepTimerType !== 'duration' || !state.sleepTimerEndsAt) {
        get().setSleepTimer('duration', extraMinutes);
        return;
      }
      const extraMs = extraMinutes * 60 * 1000;
      const newEndsAt = state.sleepTimerEndsAt + extraMs;
      const newRemaining = Math.max(0, Math.round((newEndsAt - Date.now()) / 1000));
      const newTotal = (state.sleepTimerTotalSeconds || 0) + extraMinutes * 60;
      set({
        sleepTimerEndsAt: newEndsAt,
        sleepTimerRemainingSeconds: newRemaining,
        sleepTimerTotalSeconds: newTotal,
      });
    },

    clearSleepTimer: () => {
      if (sleepTimerInterval) {
        clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
      }
      set({
        sleepTimerType: null,
        sleepTimerEndsAt: null,
        sleepTimerRemainingSeconds: null,
        sleepTimerTotalSeconds: null,
      });
    },

    playNext: (track: TrackData) => {
      const { queue, originalQueue, currentIndex, currentTrack } = get();
      if (!currentTrack) {
        get().playTrack(track);
        return;
      }
      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const newQueue = [...queue];
      newQueue.splice(curIdx + 1, 0, track);

      const newOriginal = [...originalQueue];
      let origIdx = getTrackIndex(originalQueue, currentTrack);
      if (origIdx >= 0) {
        newOriginal.splice(origIdx + 1, 0, track);
      } else {
        newOriginal.push(track);
      }

      set({ queue: newQueue, originalQueue: newOriginal });
    },

    addToQueue: (track: TrackData) => {
      const { queue, originalQueue, currentTrack } = get();
      if (!currentTrack) {
        get().playTrack(track);
        return;
      }
      set({
        queue: [...queue, track],
        originalQueue: [...originalQueue, track],
      });
    },

    removeFromQueue: (index: number) => {
      const { queue, originalQueue, currentIndex } = get();
      if (index < 0 || index >= queue.length) return;
      const removedTrack = queue[index];
      const newQueue = queue.filter((_, i) => i !== index);
      const newOriginal = originalQueue.filter((t) => getTrackIdentifier(t) !== getTrackIdentifier(removedTrack));
      let newIdx = currentIndex;
      if (index < currentIndex) {
        newIdx = Math.max(0, currentIndex - 1);
      } else if (index === currentIndex && newQueue.length > 0) {
        newIdx = Math.min(currentIndex, newQueue.length - 1);
      }
      set({ queue: newQueue, originalQueue: newOriginal, currentIndex: newIdx });
    },

    clearQueue: () => {
      const { currentTrack } = get();
      set({
        queue: currentTrack ? [currentTrack] : [],
        originalQueue: currentTrack ? [currentTrack] : [],
        currentIndex: 0,
      });
    },

    moveUpcomingTrackToTop: (trackOrIndex: number | TrackData | string) => {
      const { queue, currentIndex, currentTrack } = get();
      if (!currentTrack) return;
      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;
      let upcomingIdx = -1;
      if (typeof trackOrIndex === 'number') {
        upcomingIdx = trackOrIndex;
      } else {
        const targetId = typeof trackOrIndex === 'string' ? trackOrIndex : getTrackIdentifier(trackOrIndex);
        upcomingIdx = queue.slice(curIdx + 1).findIndex((t) => getTrackIdentifier(t) === targetId);
      }
      if (upcomingIdx >= 0) {
        get().reorderUpcomingTrackRange(upcomingIdx, 0);
      }
    },

    removeUpcomingTrack: (trackOrIndex: number | TrackData | string) => {
      const { queue, currentIndex, currentTrack } = get();
      if (!currentTrack) return;
      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;
      let actualIndex = -1;
      if (typeof trackOrIndex === 'number') {
        actualIndex = curIdx + 1 + trackOrIndex;
      } else {
        const targetId = typeof trackOrIndex === 'string' ? trackOrIndex : getTrackIdentifier(trackOrIndex);
        const upcomingIdx = queue.slice(curIdx + 1).findIndex((t) => getTrackIdentifier(t) === targetId);
        if (upcomingIdx >= 0) {
          actualIndex = curIdx + 1 + upcomingIdx;
        }
      }
      if (actualIndex >= 0) {
        get().removeFromQueue(actualIndex);
      }
    },

    reorderUpcomingTrack: (upcomingIndex: number, direction: 'up' | 'down') => {
      const { queue, originalQueue, currentIndex, currentTrack } = get();
      if (!currentTrack || queue.length <= 1) return;

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const actualIndex = curIdx + 1 + upcomingIndex;
      const targetIndex = direction === 'up' ? actualIndex - 1 : actualIndex + 1;

      // Keep within the upcoming tracks boundary (cannot displace now playing track)
      if (targetIndex <= curIdx || targetIndex >= queue.length) return;

      const newQueue = [...queue];
      const [movedItem] = newQueue.splice(actualIndex, 1);
      newQueue.splice(targetIndex, 0, movedItem);

      // Also sync originalQueue if present
      let newOriginal = [...originalQueue];
      const origActual = getTrackIndex(originalQueue, movedItem);
      const neighborItem = queue[targetIndex];
      const origTarget = getTrackIndex(originalQueue, neighborItem);
      if (origActual >= 0 && origTarget >= 0) {
        newOriginal.splice(origActual, 1);
        newOriginal.splice(origTarget, 0, movedItem);
      }

      set({ queue: newQueue, originalQueue: newOriginal });
    },

    reorderUpcomingTrackRange: (fromUpcomingIdx: number, toUpcomingIdx: number) => {
      const { queue, originalQueue, currentIndex, currentTrack } = get();
      if (!currentTrack || queue.length <= 1) return;

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const actualFrom = curIdx + 1 + fromUpcomingIdx;
      const actualTo = curIdx + 1 + toUpcomingIdx;

      if (actualFrom <= curIdx || actualFrom >= queue.length || actualTo <= curIdx || actualTo >= queue.length) return;

      const newQueue = [...queue];
      const [movedItem] = newQueue.splice(actualFrom, 1);
      newQueue.splice(actualTo, 0, movedItem);

      let newOriginal = [...originalQueue];
      const origActual = getTrackIndex(originalQueue, movedItem);
      if (origActual >= 0) {
        newOriginal.splice(origActual, 1);
        const refItem = actualTo > 0 ? newQueue[actualTo - 1] : (newQueue[actualTo + 1] || null);
        if (refItem) {
          const refIdxInOrig = getTrackIndex(newOriginal, refItem);
          if (refIdxInOrig >= 0) {
            newOriginal.splice(actualTo > 0 ? refIdxInOrig + 1 : refIdxInOrig, 0, movedItem);
          } else {
            newOriginal.push(movedItem);
          }
        } else {
          newOriginal.push(movedItem);
        }
      }

      set({ queue: newQueue, originalQueue: newOriginal });
    },

    reorderQueue: (fromIndex: number, toIndex: number) => {
      const { queue } = get();
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= queue.length || toIndex >= queue.length) return;
      const newQueue = [...queue];
      const [movedItem] = newQueue.splice(fromIndex, 1);
      newQueue.splice(toIndex, 0, movedItem);
      set({ queue: newQueue });
    },

    startMix: async (track: TrackData) => {
      const trackId = getTrackIdentifier(track);
      if (!trackId) return;
      try {
        set({ isLoading: true });
        const related = await MusicApi.getRelatedTracks(trackId);
        const filtered = related.filter((t) => getTrackIdentifier(t) !== trackId);
        const mixQueue = [track, ...filtered];
        await get().playTrack(track, mixQueue);
      } catch (err) {
        console.warn('Start mix fallback:', err);
        await get().playTrack(track, [track]);
      }
    },

    updatePlaybackStatus: (position: number, duration: number, isPlaying: boolean, didJustFinish?: boolean) => {
      // Stale event guard: when switching tracks (isLoading is true), ignore lingering position events from previous track!
      if (get().isLoading) {
        return;
      }
      const currentPos = get().positionMs || 0;
      const validPosition = (typeof position === 'number' && !isNaN(position) && isFinite(position))
        ? Math.max(0, position)
        : currentPos;

      const currentDur = get().durationMs || 0;
      const validDuration = (typeof duration === 'number' && !isNaN(duration) && isFinite(duration) && duration > 0)
        ? duration
        : currentDur;

      const nextPlaying = typeof isPlaying === 'boolean' ? isPlaying : get().isPlaying;
      set({
        positionMs: validPosition,
        durationMs: validDuration,
        isPlaying: nextPlaying,
      });

      const st = get();
      if (st.currentTrack) {
        syncWebMediaMetadata(st.currentTrack, nextPlaying);
        syncWebMediaPosition(validPosition, validDuration, false);
      }

      const nowMs = Date.now();
      if (nowMs - lastPersistTick > 4000) {
        lastPersistTick = nowMs;
        if (st.currentTrack) {
          persistLastPlayback(st.currentTrack, st.queue, st.currentIndex, validPosition, validDuration);
        }
      }

      if (didJustFinish) {
        // If end_of_song sleep timer is active, pause audio immediately and clear timer
        if (get().sleepTimerType === 'end_of_song') {
          get().clearSleepTimer();
          AudioService.pause();
          set({ isPlaying: false });
          return;
        }

        const now = Date.now();
        if (now - lastAutoAdvanceTime > 1500) {
          lastAutoAdvanceTime = now;
          get().nextTrack(false);
        }
      }
    },
  };
});

// Asynchronously hydrate persisted liked tracks, sort mode, last playback session, and recent tracks
Promise.all([
  AsyncStorage.getItem(STORAGE_KEY_LIKED_TRACKS),
  AsyncStorage.getItem(STORAGE_KEY_LIKED_SORT),
  AsyncStorage.getItem(STORAGE_KEY_LAST_PLAYBACK),
  AsyncStorage.getItem(STORAGE_KEY_RECENT_TRACKS),
])
  .then(([rawTracks, rawSort, rawLastPlayback, rawRecent]) => {
    const patch: Partial<PlayerState> = {};

    if (rawTracks) {
      try {
        const parsed: TrackData[] = JSON.parse(rawTracks);
        if (Array.isArray(parsed)) {
          patch.likedTracks = parsed;
          patch.likedTrackIds = parsed.map((t) => t.youtubeId || (t as any).id || (t as any)._id).filter(Boolean);
        }
      } catch {}
    }

    if (rawSort && ['lifo', 'fifo', 'custom', 'title'].includes(rawSort)) {
      patch.likedSortMode = rawSort as any;
    }

    if (rawRecent) {
      try {
        const parsedRecent: TrackData[] = JSON.parse(rawRecent);
        if (Array.isArray(parsedRecent)) {
          patch.recentTracks = parsedRecent;
        }
      } catch {}
    }

    if (rawLastPlayback && !usePlayerStore.getState().currentTrack) {
      try {
        const saved = JSON.parse(rawLastPlayback);
        if (saved?.currentTrack) {
          patch.currentTrack = saved.currentTrack;
          patch.queue = Array.isArray(saved.queue) && saved.queue.length > 0 ? saved.queue : [saved.currentTrack];
          patch.originalQueue = patch.queue;
          patch.currentIndex = typeof saved.currentIndex === 'number' ? saved.currentIndex : 0;
          patch.positionMs = typeof saved.positionMs === 'number' ? saved.positionMs : 0;
          patch.durationMs =
            typeof saved.durationMs === 'number' && saved.durationMs > 0
              ? saved.durationMs
              : saved.currentTrack.duration
              ? saved.currentTrack.duration * 1000
              : 0;
          patch.isPlaying = false;
        }
      } catch {}
    }

    if (Object.keys(patch).length > 0) {
      usePlayerStore.setState(patch);
      if (patch.currentTrack) {
        syncWebMediaMetadata(patch.currentTrack, false);
        syncWebMediaPosition(patch.positionMs || 0, patch.durationMs || 0, true);
      }
    }
  })
  .catch(() => {});

