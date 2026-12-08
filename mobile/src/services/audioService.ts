import { Platform } from 'react-native';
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

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API is only available on web'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeout = setTimeout(() => reject(new Error('Timed out loading YouTube IFrame API')), 12000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      try {
        prevReady?.();
      } catch {}
      resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  setTimeout(() => {
    loadYouTubeIframeApi().catch(() => {});
  }, 500);
}

export interface NativeYtBridge {
  startVideo: (
    videoId: string,
    startSeconds: number,
    volumePct: number,
    repeatOne: boolean,
  ) => Promise<void>;
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (volumePct: number) => void;
  setRepeatOne: (repeatOne: boolean) => void;
  stop: () => void;
}

class AudioEngine {
  private isInitialized: boolean = false;
  private useNativeTrackPlayer: boolean = true;
  private sound: Audio.Sound | null = null;
  private ytPlayer: any = null;
  private ytPollTimer: any = null;
  private ytRepeatOne: boolean = false;
  private ytVolumePct: number = 100;
  private nativeYtBridge: NativeYtBridge | null = null;
  private usingNativeYtWebView: boolean = false;
  private nativeYtOperationId: number = 0;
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

  registerNativeYouTubeBridge(bridge: NativeYtBridge | null) {
    this.nativeYtBridge = bridge;
  }

  hasNativeYouTubeFallback(): boolean {
    return Platform.OS !== 'web' && this.nativeYtBridge !== null;
  }

  handleNativeYouTubeEvent(msg: {
    type?: string;
    isPlaying?: boolean;
    positionMs?: number;
    durationMs?: number;
    code?: any;
  }) {
    if (!this.usingNativeYtWebView || this.nativeYtOperationId !== this.currentOperationId) {
      return;
    }
    if (msg.type === 'ended') {
      this.isPlaying = false;
      const dur = msg.durationMs || 0;
      this.onStatusUpdateCallback?.({
        isLoaded: true,
        positionMillis: dur,
        durationMillis: dur,
        isPlaying: false,
        didJustFinish: true,
      });
      return;
    }
    if (msg.type === 'progress' || msg.type === 'state') {
      if (typeof msg.isPlaying === 'boolean') {
        this.isPlaying = msg.isPlaying;
      }
      this.onStatusUpdateCallback?.({
        isLoaded: true,
        positionMillis: Math.max(0, msg.positionMs || 0),
        durationMillis: Math.max(0, msg.durationMs || 0),
        isPlaying: this.isPlaying,
        didJustFinish: false,
      });
      return;
    }
    if (msg.type === 'error') {
      this.isPlaying = false;
      this.onPlaybackErrorCallback?.(new Error(`Native YouTube embed error (${msg.code})`));
    }
  }

  async playNativeYouTubeFallback(
    videoId: string,
    repeatMode: 'off' | 'all' | 'one' = 'off',
    startPositionMs: number = 0,
  ): Promise<void> {
    if (!this.nativeYtBridge) {
      throw new Error('Native WebView YouTube player is not available in this APK build');
    }

    const operationId = ++this.currentOperationId;
    await this.init();
    if (operationId !== this.currentOperationId) return;

    if (this.useNativeTrackPlayer && this.isInitialized) {
      try {
        await TrackPlayer.pause();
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

    this.usingNativeYtWebView = true;
    this.nativeYtOperationId = operationId;
    this.ytRepeatOne = repeatMode === 'one';
    const startSeconds = startPositionMs > 0 ? Math.floor(startPositionMs / 1000) : 0;

    await this.nativeYtBridge.startVideo(videoId, startSeconds, this.ytVolumePct, this.ytRepeatOne);
    if (operationId !== this.currentOperationId) {
      this.usingNativeYtWebView = false;
      this.nativeYtBridge?.stop();
      return;
    }
    this.hasLoadedAudio = true;
    this.isPlaying = true;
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

  private destroyWebYouTubePlayer() {
    if (this.ytPollTimer) {
      clearInterval(this.ytPollTimer);
      this.ytPollTimer = null;
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.stopVideo?.();
        this.ytPlayer.destroy?.();
      } catch {}
      this.ytPlayer = null;
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const existing = document.getElementById('doga-yt-fallback-host');
      if (existing) {
        existing.innerHTML = '';
      }
    }
  }

  /**
   * Official YouTube IFrame Player fallback for Web when long (1-2hr+) mixes or non-CDN tracks
   * are blocked by YouTube datacenter checks on the backend proxy.
   */
  async playYouTubeWebFallback(
    videoId: string,
    repeatMode: 'off' | 'all' | 'one' = 'off',
    startPositionMs: number = 0,
  ): Promise<void> {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      throw new Error('YouTube Web fallback only runs on web');
    }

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
    this.destroyWebYouTubePlayer();
    this.ytRepeatOne = repeatMode === 'one';

    const YT = await loadYouTubeIframeApi();
    if (operationId !== this.currentOperationId) return;

    let host = document.getElementById('doga-yt-fallback-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'doga-yt-fallback-host';
      Object.assign(host.style, {
        position: 'fixed',
        width: '240px',
        height: '135px',
        right: '0px',
        bottom: '0px',
        opacity: '0.001',
        zIndex: '-1',
        pointerEvents: 'none',
      });
      document.body.appendChild(host);
    }
    const target = document.createElement('div');
    host.innerHTML = '';
    host.appendChild(target);

    const startSeconds = startPositionMs > 0 ? Math.floor(startPositionMs / 1000) : 0;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const failTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.destroyWebYouTubePlayer();
          reject(new Error('YouTube embed timed out before playback started'));
        }
      }, 15000);

      const player = new YT.Player(target, {
        width: '200',
        height: '200',
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          rel: 0,
          start: startSeconds,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (e: any) => {
            if (operationId !== this.currentOperationId) {
              try {
                e.target.destroy();
              } catch {}
              return;
            }
            try {
              e.target.setVolume?.(this.ytVolumePct);
              e.target.unMute?.();
              if (startSeconds > 0) e.target.seekTo?.(startSeconds, true);
              e.target.playVideo?.();
              this.hasLoadedAudio = true;
              this.isPlaying = true;
              if (!settled) {
                settled = true;
                clearTimeout(failTimer);
                resolve();
              }
            } catch (readyErr) {
              if (!settled) {
                settled = true;
                clearTimeout(failTimer);
                reject(readyErr);
              }
            }
          },
          onStateChange: (e: any) => {
            if (operationId !== this.currentOperationId) return;
            const YTState = window.YT?.PlayerState || {};
            if (e.data === YTState.ENDED) {
              if (this.ytRepeatOne) {
                try {
                  e.target.seekTo?.(0, true);
                  e.target.playVideo?.();
                  return;
                } catch {}
              }
              this.isPlaying = false;
              const dur = Math.round((e.target.getDuration?.() || 0) * 1000);
              this.onStatusUpdateCallback?.({
                isLoaded: true,
                positionMillis: dur,
                durationMillis: dur,
                isPlaying: false,
                didJustFinish: true,
              });
              return;
            }
            const playingNow = e.data === YTState.PLAYING || e.data === YTState.BUFFERING;
            this.isPlaying = e.data === YTState.PLAYING;
            const pos = Math.round((e.target.getCurrentTime?.() || 0) * 1000);
            const dur = Math.round((e.target.getDuration?.() || 0) * 1000);
            if (playingNow || e.data === YTState.PAUSED) {
              this.onStatusUpdateCallback?.({
                isLoaded: true,
                positionMillis: Math.max(0, pos),
                durationMillis: Math.max(0, dur),
                isPlaying: this.isPlaying,
                didJustFinish: false,
              });
            }
          },
          onError: (e: any) => {
            if (operationId !== this.currentOperationId) return;
            if (!settled) {
              settled = true;
              clearTimeout(failTimer);
              this.destroyWebYouTubePlayer();
              reject(new Error(`YouTube embed player error (${e?.data})`));
            } else {
              this.isPlaying = false;
              this.onPlaybackErrorCallback?.(new Error(`YouTube embed error (${e?.data})`));
            }
          },
        },
      });

      this.ytPlayer = player;
    });

    if (operationId !== this.currentOperationId) {
      this.destroyWebYouTubePlayer();
      return;
    }

    this.ytPollTimer = setInterval(() => {
      if (operationId !== this.currentOperationId || !this.ytPlayer) return;
      try {
        const pos = Math.round((this.ytPlayer.getCurrentTime?.() || 0) * 1000);
        const dur = Math.round((this.ytPlayer.getDuration?.() || 0) * 1000);
        const stateCode = this.ytPlayer.getPlayerState?.();
        const playingNow = stateCode === 1;
        this.isPlaying = playingNow;
        if (dur > 0 || pos > 0) {
          this.onStatusUpdateCallback?.({
            isLoaded: true,
            positionMillis: Math.max(0, pos),
            durationMillis: Math.max(0, dur),
            isPlaying: playingNow,
            didJustFinish: false,
          });
        }
      } catch {}
    }, 500);
  }

  async setRepeatMode(mode: 'off' | 'all' | 'one') {
    this.ytRepeatOne = mode === 'one';
    if (this.usingNativeYtWebView) {
      this.nativeYtBridge?.setRepeatOne(this.ytRepeatOne);
    }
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

    this.destroyWebYouTubePlayer();
    if (this.usingNativeYtWebView) {
      this.usingNativeYtWebView = false;
      this.nativeYtBridge?.stop();
    }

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
          'User-Agent': audioUrl.includes('c=ANDROID')
            ? 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip'
            : 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
        }
      : undefined;

    const source: any = { uri: audioUrl };
    if (headers) {
      source.headers = headers;
    }

    let isSettingUp = true;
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
        } else if (status.error && !isSettingUp) {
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
      isSettingUp = false;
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
          isSettingUp = false;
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
          isSettingUp = false;
          console.warn('[AudioEngine] Secondary expo-av audio create failed:', secErr);
          throw secErr;
        }
      }
      isSettingUp = false;
      console.warn('[AudioEngine] Primary audio create failed:', primaryErr);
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

    this.destroyWebYouTubePlayer();
    if (this.usingNativeYtWebView) {
      this.usingNativeYtWebView = false;
      this.nativeYtBridge?.stop();
    }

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
    if (this.usingNativeYtWebView && this.nativeYtBridge) {
      this.nativeYtBridge.play();
      this.isPlaying = true;
      return;
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.playVideo?.();
        this.isPlaying = true;
        return;
      } catch {}
    }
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
    if (this.usingNativeYtWebView && this.nativeYtBridge) {
      this.nativeYtBridge.pause();
      this.isPlaying = false;
      return;
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.pauseVideo?.();
        this.isPlaying = false;
        return;
      } catch {}
    }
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
    if (this.usingNativeYtWebView && this.nativeYtBridge) {
      this.nativeYtBridge.seekTo(positionMillis / 1000);
      return;
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.seekTo?.(Math.max(0, positionMillis / 1000), true);
        return;
      } catch {}
    }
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
    this.ytVolumePct = Math.round(clamped * 100);
    if (this.usingNativeYtWebView && this.nativeYtBridge) {
      this.nativeYtBridge.setVolume(this.ytVolumePct);
    }
    if (this.ytPlayer) {
      try {
        this.ytPlayer.setVolume?.(this.ytVolumePct);
      } catch {}
    }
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
    this.destroyWebYouTubePlayer();
    if (this.usingNativeYtWebView) {
      this.usingNativeYtWebView = false;
      this.nativeYtBridge?.stop();
    }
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
