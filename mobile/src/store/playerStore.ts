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
  updatePlaybackStatus: (position: number, duration: number, isPlaying: boolean, didJustFinish?: boolean) => void;
}

// Global request sequence to cancel stale playback requests during rapid track switching
let activePlaybackRequestId = 0;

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

    playTrack: async (track: TrackData, newQueue?: TrackData[]) => {
      const requestId = ++activePlaybackRequestId;
      const state = get();
      const queue = newQueue || (state.queue.length > 0 ? state.queue : [track]);
      const trackId = track.youtubeId || (track.id && track.id.length === 11 ? track.id : '') || (track as any).id || (track as any)._id;
      const index = queue.findIndex((t) => {
        const tId = t.youtubeId || (t.id && t.id.length === 11 ? t.id : '') || (t as any).id || (t as any)._id;
        return tId === trackId;
      });

      // Stop existing audio immediately to prevent overlap and invalidate in-flight operations
      await AudioService.stop();
      if (requestId !== activePlaybackRequestId) return;

      set({
        currentTrack: track,
        queue,
        currentIndex: index >= 0 ? index : 0,
        isLoading: true,
        isPlaying: false,
        positionMs: 0,
        durationMs: track.duration ? track.duration * 1000 : 0,
      });

      try {
        // Tier 0: Direct offline local storage playback (zero latency, offline support)
        const localUri = DownloadService.getLocalUri(trackId);
        if (localUri) {
          if (requestId !== activePlaybackRequestId) return;
          console.log('[Player] Playing from offline local storage:', localUri);
          await AudioService.playStream(localUri);
          if (requestId !== activePlaybackRequestId) return;
          set({ isPlaying: true, isLoading: false });
          NotificationService.updateNotification(track, true);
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
            await AudioService.playStream(streamInfo.url);
            if (requestId !== activePlaybackRequestId) return;
            set({ isPlaying: true, isLoading: false });
            NotificationService.updateNotification(track, true);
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
            await AudioService.playStream(directUrl);
            if (requestId !== activePlaybackRequestId) return;
            set({ isPlaying: true, isLoading: false });
            NotificationService.updateNotification(track, true);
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
          await AudioService.playStream(proxyUrl);
          if (requestId !== activePlaybackRequestId) return;
          set({ isPlaying: true, isLoading: false });
          NotificationService.updateNotification(track, true);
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
        NotificationService.updateNotification(null, false);
      }
    },

    togglePlayPause: async () => {
      const { isPlaying, currentTrack } = get();
      if (!currentTrack) return;

      if (isPlaying) {
        await AudioService.pause();
        set({ isPlaying: false });
        NotificationService.updateNotification(currentTrack, false);
      } else {
        await AudioService.resume();
        set({ isPlaying: true });
        NotificationService.updateNotification(currentTrack, true);
      }
    },

    nextTrack: async () => {
      const { queue, currentIndex, currentTrack, repeatMode, playTrack, isShuffled } = get();
      if (queue.length === 0) return;

      if (repeatMode === 'one' && queue[currentIndex]) {
        return playTrack(queue[currentIndex]);
      }

      if (isShuffled && queue.length > 1) {
        let randIdx = Math.floor(Math.random() * queue.length);
        if (randIdx === currentIndex) {
          randIdx = (currentIndex + 1) % queue.length;
        }
        return playTrack(queue[randIdx]);
      }

      let curIdx = currentIndex;
      if (curIdx < 0 && currentTrack) {
        const curId = currentTrack.youtubeId || (currentTrack as any).id || (currentTrack as any)._id;
        curIdx = queue.findIndex((t) => (t.youtubeId || (t as any).id || (t as any)._id) === curId);
      }

      const nextIndex = curIdx + 1;
      if (nextIndex < queue.length) {
        await playTrack(queue[nextIndex]);
      } else if (repeatMode === 'all') {
        await playTrack(queue[0]);
      }
    },

    previousTrack: async () => {
      const { queue, currentIndex, currentTrack, positionMs, playTrack, seekTo } = get();
      if (queue.length === 0) return;

      // If already playing more than 3s, restart current song
      if (positionMs > 3000) {
        return seekTo(0);
      }

      let curIdx = currentIndex;
      if (curIdx < 0 && currentTrack) {
        const curId = currentTrack.youtubeId || (currentTrack as any).id || (currentTrack as any)._id;
        curIdx = queue.findIndex((t) => (t.youtubeId || (t as any).id || (t as any)._id) === curId);
      }

      const prevIndex = curIdx - 1;
      if (prevIndex >= 0) {
        await playTrack(queue[prevIndex]);
      } else {
        await seekTo(0);
      }
    },

    seekTo: async (ms: number) => {
      const bounded = Math.max(0, ms);
      set({ positionMs: bounded });
      await AudioService.seekTo(bounded);
    },

    seekForward: async (seconds: number = 10) => {
      const { positionMs, durationMs, seekTo } = get();
      const target = durationMs > 0 ? Math.min(positionMs + seconds * 1000, durationMs) : positionMs + seconds * 1000;
      await seekTo(target);
    },

    seekBackward: async (seconds: number = 10) => {
      const { positionMs, seekTo } = get();
      const target = Math.max(0, positionMs - seconds * 1000);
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

    updatePlaybackStatus: (position: number, duration: number, isPlaying: boolean, didJustFinish?: boolean) => {
      set({
        positionMs: position,
        durationMs: duration || get().durationMs,
        isPlaying,
      });

      if (didJustFinish) {
        get().nextTrack();
      }
    },
  };
});
