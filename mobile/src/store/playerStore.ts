import { create } from 'zustand';
import { TrackData, MusicApi } from '../api/client';
import { AudioService } from '../services/audioService';
import { NotificationService } from '../services/notificationService';
import { DownloadService } from '../services/downloadService';

interface PlayerState {
  currentTrack: TrackData | null;
  queue: TrackData[];
  currentIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  positionMs: number;
  durationMs: number;
  isFullScreen: boolean;
  isShuffled: boolean;
  repeatMode: 'off' | 'all' | 'one';
  likedTrackIds: string[];

  // Sleep Timer
  sleepTimerType: 'duration' | 'end_of_song' | null;
  sleepTimerEndsAt: number | null;
  sleepTimerRemainingSeconds: number | null;

  // Actions
  playTrack: (track: TrackData, newQueue?: TrackData[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  seekForward: (seconds?: number) => Promise<void>;
  seekBackward: (seconds?: number) => Promise<void>;
  setFullScreen: (open: boolean) => void;
  toggleLike: (youtubeId: string) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  setSleepTimer: (type: 'duration' | 'end_of_song', minutes?: number) => void;
  clearSleepTimer: () => void;
  playNext: (track: TrackData) => void;
  addToQueue: (track: TrackData) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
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
      if (nextId && !DownloadService.isDownloaded(nextId)) {
        // Pre-warm backend Redis cache and phone HTTP DNS in background
        MusicApi.getStreamUrl(nextId).catch(() => {
          // If not on CDN, pre-warm client direct YouTube URL into memory
          MusicApi.getDirectAudioUrl(nextId).catch(() => {});
        });
      }
    }
  } catch {}
};

export const usePlayerStore = create<PlayerState>((set, get) => {
  // Dismiss any lingering legacy text notifications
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

  return {
    currentTrack: null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    isLoading: false,
    positionMs: 0,
    durationMs: 0,
    isFullScreen: false,
    isShuffled: false,
    repeatMode: 'off',
    likedTrackIds: [],
    sleepTimerType: null,
    sleepTimerEndsAt: null,
    sleepTimerRemainingSeconds: null,

    playTrack: async (track: TrackData, newQueue?: TrackData[]) => {
      const requestId = ++activePlaybackRequestId;
      const state = get();
      const queue = newQueue || (state.queue.length > 0 ? state.queue : [track]);
      const trackId = getTrackIdentifier(track);
      let index = getTrackIndex(queue, track);
      if (index < 0) index = 0;

      // 1. Immediately update UI state on the exact millisecond of the tap (0ms visual feedback)
      set({
        currentTrack: track,
        queue,
        currentIndex: index,
        isLoading: true,
        isPlaying: false,
        positionMs: 0,
        durationMs: track.duration ? track.duration * 1000 : 0,
      });

      // 2. Stop existing audio immediately to prevent overlap and invalidate in-flight operations
      await AudioService.stop();
      if (requestId !== activePlaybackRequestId) return;

      // Always supply upcoming track so Android Notification/Lockscreen Media Session shows Next (>>|)
      let upcomingTrack: TrackData | null = null;
      if (queue.length > 1) {
        upcomingTrack = index < queue.length - 1 ? queue[index + 1] : queue[0];
      }

      try {
        // Tier 0: Direct offline local storage playback (zero latency, offline support)
        const localUri = DownloadService.getLocalUri(trackId);
        if (localUri) {
          if (requestId !== activePlaybackRequestId) return;
          console.log('[Player] Playing from offline local storage:', localUri);
          await AudioService.playStream(localUri, track, upcomingTrack);
          if (requestId !== activePlaybackRequestId) return;
          set({ isPlaying: true, isLoading: false });
          MusicApi.logPlay(trackId);
          prefetchNextTrack(queue, trackId);
          return;
        }

        // Tier 1: Verified High-Speed CDN Stream (strictly matching original song & artist, 0ms latency)
        try {
          const streamInfo = await MusicApi.getStreamUrl(trackId);
          if (streamInfo?.url) {
            if (requestId !== activePlaybackRequestId) return;
            console.log('[Player] Playing verified backend CDN stream:', streamInfo.url);
            await AudioService.playStream(streamInfo.url, track, upcomingTrack);
            if (requestId !== activePlaybackRequestId) return;
            set({ isPlaying: true, isLoading: false });
            MusicApi.logPlay(trackId);
            prefetchNextTrack(queue, trackId);
            return;
          }
        } catch (streamErr) {
          console.warn('[Player] Backend CDN stream resolution skipped/failed, attempting client direct resolution:', streamErr);
        }

        // Tier 2: Client Direct Resolution (100% authentic YouTube audio directly on device, zero bot block on mobile IP)
        try {
          if (requestId !== activePlaybackRequestId) return;
          const directUrl = await MusicApi.getDirectAudioUrl(trackId);
          if (directUrl) {
            if (requestId !== activePlaybackRequestId) return;
            console.log('[Player] Playing authentic client direct stream:', directUrl);
            await AudioService.playStream(directUrl, track, upcomingTrack);
            if (requestId !== activePlaybackRequestId) return;
            set({ isPlaying: true, isLoading: false });
            MusicApi.logPlay(trackId);
            prefetchNextTrack(queue, trackId);
            return;
          }
        } catch (directErr) {
          console.warn('[Player] Client direct stream resolution failed, attempting proxy:', directErr);
        }

        // Tier 3: High-speed authentic stream proxy
        try {
          if (requestId !== activePlaybackRequestId) return;
          const proxyUrl = MusicApi.getProxyStreamUrl(trackId);
          console.log('[Player] Playing via proxy stream:', proxyUrl);
          await AudioService.playStream(proxyUrl, track, upcomingTrack);
          if (requestId !== activePlaybackRequestId) return;
          set({ isPlaying: true, isLoading: false });
          MusicApi.logPlay(trackId);
          prefetchNextTrack(queue, trackId);
          return;
        } catch (proxyErr) {
          console.warn('[Player] Proxy streaming failed:', proxyErr);
          throw proxyErr;
        }
      } catch (err: any) {
        if (requestId !== activePlaybackRequestId) return;
        console.error('All playback strategies failed:', err?.message || err);
        set({ isLoading: false, isPlaying: false });
      }
    },

    togglePlayPause: async () => {
      const { isPlaying, currentTrack } = get();
      if (!currentTrack) return;

      if (isPlaying) {
        await AudioService.pause();
        set({ isPlaying: false });
      } else {
        await AudioService.resume();
        set({ isPlaying: true });
      }
    },

    nextTrack: async () => {
      const { queue, currentIndex, currentTrack, repeatMode, playTrack, isShuffled } = get();
      if (!queue || queue.length === 0) return;

      if (repeatMode === 'one' && currentTrack) {
        return playTrack(currentTrack);
      }

      if (isShuffled && queue.length > 1) {
        let randIdx = Math.floor(Math.random() * queue.length);
        if (randIdx === currentIndex) {
          randIdx = (currentIndex + 1) % queue.length;
        }
        return playTrack(queue[randIdx]);
      }

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const nextIndex = curIdx + 1;
      if (nextIndex < queue.length) {
        await playTrack(queue[nextIndex]);
      } else if (repeatMode === 'all' || queue.length > 1) {
        await playTrack(queue[0]);
      }
    },

    previousTrack: async () => {
      const { queue, currentIndex, currentTrack, positionMs, playTrack, seekTo } = get();
      if (!queue || queue.length === 0) return;

      // If already playing more than 3s, restart current song
      if (positionMs > 3000) {
        return seekTo(0);
      }

      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const prevIndex = curIdx - 1;
      if (prevIndex >= 0) {
        await playTrack(queue[prevIndex]);
      } else if (queue.length > 1) {
        await playTrack(queue[queue.length - 1]);
      } else {
        await seekTo(0);
      }
    },

    seekTo: async (ms: number) => {
      const safeMs = typeof ms === 'number' && !isNaN(ms) && isFinite(ms) ? Math.max(0, ms) : 0;
      set({ positionMs: safeMs });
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

    setFullScreen: (open: boolean) => {
      set({ isFullScreen: open });
    },

    toggleLike: (youtubeId: string) => {
      const { likedTrackIds } = get();
      if (likedTrackIds.includes(youtubeId)) {
        set({ likedTrackIds: likedTrackIds.filter((id) => id !== youtubeId) });
      } else {
        set({ likedTrackIds: [...likedTrackIds, youtubeId] });
      }
    },

    toggleShuffle: () => {
      set((state) => ({ isShuffled: !state.isShuffled }));
    },

    toggleRepeat: () => {
      set((state) => {
        const modes: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
        const nextMode = modes[(modes.indexOf(state.repeatMode) + 1) % modes.length];
        return { repeatMode: nextMode };
      });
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
        });
        return;
      }

      const durationMinutes = minutes || 15;
      const endsAt = Date.now() + durationMinutes * 60 * 1000;
      set({
        sleepTimerType: 'duration',
        sleepTimerEndsAt: endsAt,
        sleepTimerRemainingSeconds: durationMinutes * 60,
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
          });
        } else {
          set({ sleepTimerRemainingSeconds: remaining });
        }
      }, 1000);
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
      });
    },

    playNext: (track: TrackData) => {
      const { queue, currentIndex, currentTrack } = get();
      if (!currentTrack) {
        get().playTrack(track);
        return;
      }
      let curIdx = getTrackIndex(queue, currentTrack);
      if (curIdx < 0) curIdx = currentIndex >= 0 ? currentIndex : 0;

      const newQueue = [...queue];
      newQueue.splice(curIdx + 1, 0, track);
      set({ queue: newQueue });
    },

    addToQueue: (track: TrackData) => {
      const { queue, currentTrack } = get();
      if (!currentTrack) {
        get().playTrack(track);
        return;
      }
      set({ queue: [...queue, track] });
    },

    removeFromQueue: (index: number) => {
      const { queue, currentIndex } = get();
      if (index < 0 || index >= queue.length) return;
      const newQueue = queue.filter((_, i) => i !== index);
      let newIdx = currentIndex;
      if (index < currentIndex) {
        newIdx = Math.max(0, currentIndex - 1);
      } else if (index === currentIndex && newQueue.length > 0) {
        newIdx = Math.min(currentIndex, newQueue.length - 1);
      }
      set({ queue: newQueue, currentIndex: newIdx });
    },

    clearQueue: () => {
      const { currentTrack } = get();
      set({ queue: currentTrack ? [currentTrack] : [], currentIndex: 0 });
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
      const currentPos = get().positionMs || 0;
      const validPosition = (typeof position === 'number' && !isNaN(position) && isFinite(position))
        ? Math.max(0, position)
        : currentPos;

      const currentDur = get().durationMs || 0;
      const validDuration = (typeof duration === 'number' && !isNaN(duration) && isFinite(duration) && duration > 0)
        ? duration
        : currentDur;

      set({
        positionMs: validPosition,
        durationMs: validDuration,
        isPlaying: typeof isPlaying === 'boolean' ? isPlaying : get().isPlaying,
      });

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
          get().nextTrack();
        }
      }
    },
  };
});
