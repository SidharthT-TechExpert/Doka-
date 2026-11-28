import TrackPlayer, {
  Capability,
  AppKilledPlaybackBehavior,
  State,
  Event,
  RepeatMode,
} from 'react-native-track-player';
import { Audio, InterruptionModeIOS, InterruptionModeAndroid } from 'expo-av';
import { TrackData } from '../api/client';
import { DownloadService } from './downloadService';

class AudioEngine {
  private isInitialized: boolean = false;
  private useNativeTrackPlayer: boolean = true;
  private sound: Audio.Sound | null = null;
  private hasLoadedAudio: boolean = false;
  private onStatusUpdateCallback: ((status: any) => void) | null = null;
  private onPlaybackErrorCallback: ((error: any) => void) | null = null;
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

  setOnPlaybackError(callback: (error: any) => void) {
    this.onPlaybackErrorCallback = callback;
  }

  hasLoadedTrack(): boolean {
    return this.hasLoadedAudio;
  }

  async init() {
    if (this.isInitialized) return;

    try {
      await TrackPlayer.setupPlayer({
        autoHandleInterruptions: true,
        minBuffer: 15,
        maxBuffer: 45,
        playBuffer: 1.8,
        backBuffer: 10,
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
        notificationCapabilities: [
          Capability.SkipToPrevious,
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SeekTo,
        ],
        compactCapabilities: [
          Capability.SkipToPrevious,
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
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
        // When TrackPlayer advances past index 0 (current item finished, next started)
        if (e.index !== undefined && e.index !== null && e.index > 0) {
          triggerEnded();
        }
      });

      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
        triggerEnded();
      });

      // Remote notification media controls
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

      // Catch ExoPlayer/TrackPlayer playback errors (403 forbidden, network drops, broken streams)
      TrackPlayer.addEventListener(Event.PlaybackError, (error) => {
        console.warn('[AudioEngine] PlaybackError received from TrackPlayer:', error);
        this.isPlaying = false;
        this.onPlaybackErrorCallback?.(error);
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
        interruptionModeIOS: InterruptionModeIOS.DoNotMix,
        shouldDuckAndroid: true,
        interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
        playThroughEarpieceAndroid: false,
      });
      this.isInitialized = true;
      console.log('[AudioEngine] Expo Audio initialized successfully with background playback');
    } catch (err) {
      console.warn('[AudioEngine] Audio mode config warning:', err);
      this.isInitialized = true;
    }
  }

  setOnStatusUpdate(callback: (status: any) => void) {
    this.onStatusUpdateCallback = callback;
    if (this.sound) {
      this.sound.setOnPlaybackStatusUpdate(callback);
    }
  }

  async setRepeatMode(mode: 'off' | 'all' | 'one') {
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        const tpMode =
          mode === 'one'
            ? RepeatMode.Track
            : mode === 'all'
            ? RepeatMode.Queue
            : RepeatMode.Off;
        await TrackPlayer.setRepeatMode(tpMode);
      } catch {}
    }
    if (this.sound) {
      try {
        await this.sound.setIsLoopingAsync(mode === 'one');
      } catch (e) {
        console.warn('[AudioEngine] Set repeat mode error:', e);
      }
    }
  }

  async playWithExpoAv(
    audioUrl: string,
    track?: TrackData | null,
    nextTrack?: TrackData | null,
    repeatMode: 'off' | 'all' | 'one' = 'off',
    startPositionMs: number = 0,
  ) {
    const operationId = ++this.currentOperationId;
    await this.init();
    if (operationId !== this.currentOperationId) return;

    if (this.sound) {
      const prevSound = this.sound;
      this.sound = null;
      try {
        await prevSound.stopAsync();
        await prevSound.unloadAsync();
      } catch {}
    }
    if (operationId !== this.currentOperationId) return;

    const isGoogleVideo = audioUrl.includes('googlevideo.com');
    const headers = isGoogleVideo
      ? {
          'User-Agent':
            'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
        }
      : undefined;

    const source: any = { uri: audioUrl };
    if (headers) {
      source.headers = headers;
    }

    const safeStatusUpdate = (status: any) => {
      if (this.currentOperationId === operationId) {
        if (status.isLoaded) {
          this.isPlaying = status.isPlaying;
          this.onStatusUpdateCallback?.({
            isLoaded: true,
            positionMillis: status.positionMillis || 0,
            durationMillis: status.durationMillis || 0,
            isPlaying: status.isPlaying,
            didJustFinish: status.didJustFinish || false,
          });
        } else if (status.error) {
          console.warn('[AudioEngine] Playback error reported by native player:', status.error);
          this.isPlaying = false;
          this.onPlaybackErrorCallback?.(status.error);
        }
      }
    };

    try {
      const resumePos = startPositionMs > 0 ? startPositionMs : 0;
      const { sound } = await Audio.Sound.createAsync(
        source,
        { shouldPlay: true, progressUpdateIntervalMillis: 500, positionMillis: resumePos },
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
      this.hasLoadedAudio = true;
      this.isPlaying = true;
      if (resumePos > 0) {
        try {
          await sound.setPositionAsync(resumePos);
        } catch {}
      }
      if (repeatMode === 'one') {
        await sound.setIsLoopingAsync(true);
      }
      console.log('[AudioEngine] Audio stream playing successfully with expo-av:', audioUrl);
      return;
    } catch (primaryErr) {
      if (headers) {
        try {
          const resumePos = startPositionMs > 0 ? startPositionMs : 0;
          const { sound } = await Audio.Sound.createAsync(
            { uri: audioUrl },
            { shouldPlay: true, progressUpdateIntervalMillis: 500, positionMillis: resumePos },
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
          this.hasLoadedAudio = true;
          this.isPlaying = true;
          if (resumePos > 0) {
            try {
              await sound.setPositionAsync(resumePos);
            } catch {}
          }
          if (repeatMode === 'one') {
            await sound.setIsLoopingAsync(true);
          }
          return;
        } catch (secErr) {
          console.warn('[AudioEngine] Secondary expo-av audio create failed:', secErr);
          this.onPlaybackErrorCallback?.(secErr);
          throw secErr;
        }
      }
      console.warn('[AudioEngine] Primary audio create failed:', primaryErr);
      this.onPlaybackErrorCallback?.(primaryErr);
      throw primaryErr;
    }
  }

  async playStream(
    audioUrl: string,
    track?: TrackData | null,
    nextTrack?: TrackData | null,
    repeatMode: 'off' | 'all' | 'one' = 'off',
    startPositionMs: number = 0,
  ) {
    const operationId = ++this.currentOperationId;
    await this.init();
    if (operationId !== this.currentOperationId) return;

    const isGoogleVideo = audioUrl.includes('googlevideo.com');
    if (isGoogleVideo) {
      // Direct GoogleVideo links require strict iOS User-Agent headers which ExoPlayer/RNTP strips on Android.
      // Playing with expo-av natively passes the User-Agent headers, preventing 403 Forbidden!
      return this.playWithExpoAv(audioUrl, track, nextTrack, repeatMode, startPositionMs);
    }

    if (this.useNativeTrackPlayer) {
      try {
        await TrackPlayer.reset();
        if (operationId !== this.currentOperationId) return;

        const currentTrackId = track?.youtubeId || (track as any)?.id || `track-${Date.now()}`;
        const trackTitle = track?.title || 'Unknown Title';
        const trackArtist = track?.artist || 'Doga Pure Audio';
        const localArt = DownloadService.getLocalArtworkUri(currentTrackId);
        const trackArtwork = localArt || track?.thumbnailUrl || undefined;
        const trackDuration = track?.duration || 0;

        const currentTrackItem: any = {
          id: currentTrackId,
          url: audioUrl,
          title: trackTitle,
          artist: trackArtist,
          artwork: trackArtwork,
          duration: trackDuration,
        };

        const tracksToAdd: any[] = [currentTrackItem];

        // Register next track so Android Notification & Lock Screen shows the Next button >>|
        if (nextTrack) {
          const nextTrackId =
            nextTrack.youtubeId ||
            (nextTrack as any)?.id ||
            `next-${Date.now()}`;
          const localUri = DownloadService.getLocalUri(nextTrackId);
          const nextArt = DownloadService.getLocalArtworkUri(nextTrackId);
          tracksToAdd.push({
            id: nextTrackId,
            url: localUri || audioUrl,
            title: nextTrack.title || 'Next Track',
            artist: nextTrack.artist || 'Doga Pure Audio',
            artwork: nextArt || nextTrack.thumbnailUrl || undefined,
            duration: nextTrack.duration || 0,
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
        try {
          await TrackPlayer.seekTo(startPositionMs > 0 ? startPositionMs / 1000 : 0);
        } catch {}
        await TrackPlayer.play();
        this.hasLoadedAudio = true;
        this.isPlaying = true;
        console.log('[AudioEngine] TrackPlayer playing with MediaStyle notification and Next button');
        return;
      } catch (err) {
        console.warn('[AudioEngine] TrackPlayer play error, trying fallback to expo-av:', err);
      }
    }

    return this.playWithExpoAv(audioUrl, track, nextTrack, repeatMode, startPositionMs);
  }

  async resume() {
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.play();
        this.isPlaying = true;
        return;
      } catch {}
    }
    if (this.sound) {
      try {
        await this.sound.playAsync();
        this.isPlaying = true;
      } catch (e) {
        console.warn('[AudioEngine] Resume error:', e);
      }
    }
  }

  async pause() {
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.pause();
        this.isPlaying = false;
        return;
      } catch {}
    }
    if (this.sound) {
      try {
        await this.sound.pauseAsync();
        this.isPlaying = false;
      } catch (e) {
        console.warn('[AudioEngine] Pause error:', e);
      }
    }
  }

  async seekTo(positionMillis: number) {
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.seekTo(positionMillis / 1000);
        return;
      } catch {}
    }
    if (this.sound) {
      try {
        await this.sound.setPositionAsync(positionMillis);
      } catch (e) {
        console.warn('[AudioEngine] Seek error:', e);
      }
    }
  }

  async setVolume(volume: number) {
    const clamped = Math.max(0, Math.min(1, volume));
    if (this.sound) {
      try {
        await this.sound.setVolumeAsync(clamped);
      } catch (e) {
        console.warn('[AudioEngine] Set volume error:', e);
      }
    }
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.setVolume(clamped);
      } catch (e) {
        console.warn('[AudioEngine] TrackPlayer set volume error:', e);
      }
    }
  }

  async stop() {
    this.currentOperationId++;
    this.isPlaying = false;
    this.hasLoadedAudio = false;
    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.pause();
        await TrackPlayer.seekTo(0);
        await TrackPlayer.reset();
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
