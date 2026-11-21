import { create } from 'zustand';
import { TrackData, MusicApi } from '../api/client';
import { AudioService } from '../services/audioService';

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
  setFullScreen: (open: boolean) => void;
  toggleLike: (youtubeId: string) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  updatePlaybackStatus: (position: number, duration: number, isPlaying: boolean, didJustFinish?: boolean) => void;
}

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
      const state = get();
      const queue = newQueue || (state.queue.length > 0 ? state.queue : [track]);
      const trackId = track.youtubeId || (track as any).id;
      const index = queue.findIndex((t) => (t.youtubeId || (t as any).id) === trackId);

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
        // Tier 1: Direct 320kbps Akamai CDN stream (zero redirect delay, zero bot check, 100% reliable)
        try {
          const streamInfo = await MusicApi.getStreamUrl(trackId);
          if (streamInfo?.url) {
            console.log('[Player] Playing direct CDN stream:', streamInfo.url);
            await AudioService.playStream(streamInfo.url);
            set({ isPlaying: true, isLoading: false });
            MusicApi.logPlay(trackId);
            return;
          }
        } catch (streamErr) {
          console.warn('[Player] Direct stream resolution failed, attempting proxy:', streamErr);
        }

        // Tier 2: High-speed proxy stream
        try {
          const proxyUrl = MusicApi.getProxyStreamUrl(trackId);
          console.log('[Player] Playing via proxy stream:', proxyUrl);
          await AudioService.playStream(proxyUrl);
          set({ isPlaying: true, isLoading: false });
          MusicApi.logPlay(trackId);
          return;
        } catch (proxyErr) {
          console.warn('[Player] Proxy streaming failed, falling back to direct client stream:', proxyErr);
        }

        // Tier 3: Direct client stream resolution
        const directUrl = await MusicApi.getDirectAudioUrl(trackId);
        console.log('[Player] Playing via client direct resolver:', directUrl);
        await AudioService.playStream(directUrl);

        set({ isPlaying: true, isLoading: false });

        // Record play session in background
        MusicApi.logPlay(trackId);
      } catch (err: any) {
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
      const { queue, currentIndex, repeatMode, playTrack, isShuffled } = get();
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

      const nextIndex = currentIndex + 1;
      if (nextIndex < queue.length) {
        await playTrack(queue[nextIndex]);
      } else if (repeatMode === 'all') {
        await playTrack(queue[0]);
      }
    },

    previousTrack: async () => {
      const { queue, currentIndex, positionMs, playTrack, seekTo } = get();
      if (queue.length === 0) return;

      // If already playing more than 3s, restart current song
      if (positionMs > 3000) {
        return seekTo(0);
      }

      const prevIndex = currentIndex - 1;
      if (prevIndex >= 0) {
        await playTrack(queue[prevIndex]);
      } else {
        await seekTo(0);
      }
    },

    seekTo: async (ms: number) => {
      set({ positionMs: ms });
      await AudioService.seekTo(ms);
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
