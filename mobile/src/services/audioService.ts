import TrackPlayer, {
  Capability,
  AppKilledPlaybackBehavior,
  State,
  Event,
} from 'react-native-track-player';
import { Audio } from 'expo-av';
import { TrackData } from '../api/client';

class AudioEngine {
  private isInitialized: boolean = false;
  private useNativeTrackPlayer: boolean = true;
  private sound: Audio.Sound | null = null;
  private onStatusUpdateCallback: ((status: any) => void) | null = null;
  private currentOperationId: number = 0;
  private isPlaying: boolean = false;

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
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
        ],
        notificationCapabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
        ],
      });

      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
        this.onStatusUpdateCallback?.({
          isLoaded: true,
          positionMillis: Math.round((e.position || 0) * 1000),
          durationMillis: Math.round((e.duration || 0) * 1000),
          isPlaying: this.isPlaying,
          didJustFinish: false,
        });
      });

      TrackPlayer.addEventListener(Event.PlaybackState, ({ state }) => {
        this.isPlaying = state === State.Playing;
        this.onStatusUpdateCallback?.({
          isLoaded: true,
          isPlaying: this.isPlaying,
        });
      });

      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        this.isPlaying = false;
        this.onStatusUpdateCallback?.({
          isLoaded: true,
          positionMillis: 0,
          durationMillis: 0,
          isPlaying: false,
          didJustFinish: true,
        });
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

  async playStream(audioUrl: string, track?: TrackData | null) {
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

        await TrackPlayer.add({
          id: track?.youtubeId || (track as any)?.id || `track-${Date.now()}`,
          url: audioUrl,
          title: trackTitle,
          artist: trackArtist,
          artwork: trackArtwork,
          duration: trackDuration,
          headers,
        });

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
