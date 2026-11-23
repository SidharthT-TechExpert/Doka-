import { Audio } from 'expo-av';
import { TrackData } from '../api/client';

class AudioEngine {
  private isInitialized: boolean = false;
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
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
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
    if (this.sound) {
      try {
        await this.sound.setIsLoopingAsync(mode === 'one');
      } catch (e) {
        console.warn('[AudioEngine] Set repeat mode error:', e);
      }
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

    // Stop and unload any existing sound cleanly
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
        if (status.isLoaded) {
          this.isPlaying = status.isPlaying;
          this.onStatusUpdateCallback?.({
            isLoaded: true,
            positionMillis: status.positionMillis || 0,
            durationMillis: status.durationMillis || 0,
            isPlaying: status.isPlaying,
            didJustFinish: status.didJustFinish || false,
          });
        }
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
      this.isPlaying = true;
      if (repeatMode === 'one') {
        await sound.setIsLoopingAsync(true);
      }
      return;
    } catch (primaryErr) {
      console.warn('[AudioEngine] Primary audio create failed, retrying without extension hint:', primaryErr);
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
      this.isPlaying = true;
      if (repeatMode === 'one') {
        await sound.setIsLoopingAsync(true);
      }
    }
  }

  async resume() {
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
    if (this.sound) {
      try {
        await this.sound.setPositionAsync(positionMillis);
      } catch (e) {
        console.warn('[AudioEngine] Seek error:', e);
      }
    }
  }

  async stop() {
    this.currentOperationId++;
    this.isPlaying = false;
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
