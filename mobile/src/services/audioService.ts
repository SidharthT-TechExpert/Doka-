import TrackPlayer, {
  Capability,
  AppKilledPlaybackBehavior,
  State,
  Event,
  RepeatMode,
} from 'react-native-track-player';
import { Audio } from 'expo-av';
import { TrackData, MusicApi } from '../api/client';
import { DownloadService } from './downloadService';

class AudioEngine {
  private isInitialized: boolean = false;
  private useNativeTrackPlayer: boolean = true;
  private sound: Audio.Sound | null = null;
  private onStatusUpdateCallback: ((status: any) => void) | null = null;
  private currentOperationId: number = 0;
  private isPlaying: boolean = false;
  private remoteListeners: {
    onPlay?: () => void;
    onPause?: () => void;
    onNext?: () => void;
    onPrevious?: () => void;
  } | null = null;

  setRemoteListeners(listeners: {
    onPlay?: () => void;
    onPause?: () => void;
    onNext?: () => void;
    onPrevious?: () => void;
  }) {
    this.remoteListeners = listeners;
  }

  async init() {
    if (this.isInitialized) return;

    try {
      await TrackPlayer.setupPlayer({
        autoHandleInterruptions: true,
      });

      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior:
            AppKilledPlaybackBehavior.StopPlaybackAndRemoveNotification,
        },
        progressUpdateEventInterval: 1,
        capabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
        ],
        compactCapabilities: [
          Capability.SkipToPrevious,
          Capability.Play,
          Capability.SkipToNext,
        ],
        notificationCapabilities: [
          Capability.SkipToPrevious,
          Capability.Play,
          Capability.SkipToNext,
          Capability.SeekTo,
        ],
      });

      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
        const pos = typeof e.position === 'number' && !isNaN(e.position) ? Math.round(e.position * 1000) : 0;
        const dur = typeof e.duration === 'number' && !isNaN(e.duration) ? Math.round(e.duration * 1000) : 0;
        this.onStatusUpdateCallback?.({
          isLoaded: true,
          positionMillis: Math.max(0, pos),
          durationMillis: Math.max(0, dur),
          isPlaying: this.isPlaying,
          didJustFinish: false,
        });
      });

      let lastEndedTime = 0;
      const triggerEnded = () => {
        const now = Date.now();
        if (now - lastEndedTime > 2500) {
          lastEndedTime = now;
          this.isPlaying = false;
          this.onStatusUpdateCallback?.({
            isLoaded: true,
            positionMillis: 0,
            durationMillis: 0,
            isPlaying: false,
            didJustFinish: true,
          });
        }
      };

      TrackPlayer.addEventListener(Event.PlaybackState, async ({ state }) => {
        this.isPlaying = state === State.Playing;
        let pos = 0;
        let dur = 0;
        try {
          const progress = await TrackPlayer.getProgress();
          if (progress && typeof progress.position === 'number' && !isNaN(progress.position)) {
            pos = Math.round(progress.position * 1000);
          }
          if (progress && typeof progress.duration === 'number' && !isNaN(progress.duration)) {
            dur = Math.round(progress.duration * 1000);
          }
        } catch {}

        if (state === State.Ended) {
          triggerEnded();
        } else {
          this.onStatusUpdateCallback?.({
            isLoaded: true,
            positionMillis: Math.max(0, pos),
            durationMillis: Math.max(0, dur),
            isPlaying: this.isPlaying,
            didJustFinish: false,
          });
        }
      });

      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, (e) => {
        // When TrackPlayer advances past index 0 (item 0 finished)
        if (e.index !== undefined && e.index !== null && e.index > 0) {
          triggerEnded();
        }
      });

      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        triggerEnded();
      });

      // Remote lockscreen & notification media controls
      TrackPlayer.addEventListener(Event.RemotePlay, () => {
        this.remoteListeners?.onPlay?.();
      });
      TrackPlayer.addEventListener(Event.RemotePause, () => {
        this.remoteListeners?.onPause?.();
      });
      TrackPlayer.addEventListener(Event.RemoteNext, () => {
        this.remoteListeners?.onNext?.();
      });
      TrackPlayer.addEventListener(Event.RemotePrevious, () => {
        this.remoteListeners?.onPrevious?.();
      });

      this.useNativeTrackPlayer = true;
      this.isInitialized = true;
      console.log('[AudioEngine] TrackPlayer initialized with native MediaSession');
      return;
    } catch (tpErr) {
      console.warn('[AudioEngine] TrackPlayer setup skipped, falling back to expo-av:', tpErr);
      this.useNativeTrackPlayer = false;
    }

    try {
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
      this.isInitialized = true;
    } catch (err) {
      console.warn('Audio mode config warning:', err);
    }
  }

  setOnStatusUpdate(callback: (status: any) => void) {
    this.onStatusUpdateCallback = callback;
    if (this.sound) {
      this.sound.setOnPlaybackStatusUpdate(callback);
    }
  }

  async setRepeatMode(mode: 'off' | 'all' | 'one') {
    if (this.useNativeTrackPlayer) {
      try {
        const tpMode =
          mode === 'one'
            ? RepeatMode.Track
            : mode === 'all'
            ? RepeatMode.Queue
            : RepeatMode.Off;
        await TrackPlayer.setRepeatMode(tpMode);
      } catch (e) {
        console.warn('Set repeat mode error:', e);
      }
    }
    if (this.sound) {
      try {
        await this.sound.setIsLoopingAsync(mode === 'one');
      } catch {}
    }
  }

  async playStream(
    audioUrl: string,
    track?: TrackData | null,
    nextTrack?: TrackData | null,
    repeatMode: 'off' | 'all' | 'one' = 'off',
  ) {
    const operationId = ++this.currentOperationId;
    await this.init();
    if (operationId !== this.currentOperationId) return;

    const isGoogleVideo = audioUrl.includes('googlevideo.com');
    const headers = isGoogleVideo
      ? {
          'User-Agent':
            'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
        }
      : undefined;

    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.reset();
        if (operationId !== this.currentOperationId) return;

        const trackTitle = track?.title || 'Unknown Title';
        const trackArtist = track?.artist || 'Doga Pure Audio';
        const trackArtwork = track?.thumbnailUrl || undefined;
        const trackDuration = track?.duration || 0;

        const currentTrackItem = {
          id: track?.youtubeId || (track as any)?.id || `track-${Date.now()}`,
          url: audioUrl,
          title: trackTitle,
          artist: trackArtist,
          artwork: trackArtwork,
          duration: trackDuration,
          headers,
        };

        const tracksToAdd: any[] = [currentTrackItem];

        // Register next track so Android Notification & Lock Screen shows the Next button >>|
        if (nextTrack) {
          const nextTrackId =
            nextTrack.youtubeId ||
            (nextTrack as any)?.id ||
            `next-${Date.now()}`;
          const localUri = DownloadService.getLocalUri(nextTrackId);
          tracksToAdd.push({
            id: nextTrackId,
            url: localUri || audioUrl,
            title: nextTrack.title || 'Next Track',
            artist: nextTrack.artist || 'Doga Pure Audio',
            artwork: nextTrack.thumbnailUrl || undefined,
            duration: nextTrack.duration || 0,
            headers,
          });
        }

        await TrackPlayer.add(tracksToAdd);

        const tpMode =
          repeatMode === 'one'
            ? RepeatMode.Track
            : repeatMode === 'all'
            ? RepeatMode.Queue
            : RepeatMode.Off;
        await TrackPlayer.setRepeatMode(tpMode);

        if (operationId !== this.currentOperationId) return;
        await TrackPlayer.play();
        this.isPlaying = true;
        return;
      } catch (err) {
        console.warn('[AudioEngine] TrackPlayer play error, trying fallback:', err);
      }
    }

    // Fallback: expo-av
    if (this.sound) {
      const prevSound = this.sound;
      this.sound = null;
      try {
        await prevSound.stopAsync();
        await prevSound.unloadAsync();
      } catch {}
    }
    if (operationId !== this.currentOperationId) return;

    const extensionHint = audioUrl.includes('.webm') ? 'webm' : 'mp4';
    const safeStatusUpdate = (status: any) => {
      if (this.currentOperationId === operationId) {
        this.onStatusUpdateCallback?.(status);
      }
    };

    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl, overrideFileExtensionAndroid: extensionHint, headers },
        { shouldPlay: true, progressUpdateIntervalMillis: 500 },
        safeStatusUpdate,
      );
      if (operationId !== this.currentOperationId) {
        try {
          await sound.stopAsync();
          await sound.unloadAsync();
        } catch {}
        return;
      }
      this.sound = sound;
      return;
    } catch {
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl, headers },
        { shouldPlay: true, progressUpdateIntervalMillis: 500 },
        safeStatusUpdate,
      );
      if (operationId !== this.currentOperationId) {
        try {
          await sound.stopAsync();
          await sound.unloadAsync();
        } catch {}
        return;
      }
      this.sound = sound;
    }
  }

  async resume() {
    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.play();
        this.isPlaying = true;
        return;
      } catch {}
    }
    if (this.sound) {
      await this.sound.playAsync();
    }
  }

  async pause() {
    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.pause();
        this.isPlaying = false;
        return;
      } catch {}
    }
    if (this.sound) {
      await this.sound.pauseAsync();
    }
  }

  async seekTo(positionMillis: number) {
    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.seekTo(positionMillis / 1000);
        return;
      } catch {}
    }
    if (this.sound) {
      await this.sound.setPositionAsync(positionMillis);
    }
  }

  async stop() {
    this.currentOperationId++;
    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.reset();
        this.isPlaying = false;
      } catch {}
    }
    if (this.sound) {
      const prevSound = this.sound;
      this.sound = null;
      try {
        await prevSound.stopAsync();
        await prevSound.unloadAsync();
      } catch {}
    }
  }
}

export const AudioService = new AudioEngine();
