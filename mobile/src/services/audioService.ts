import { Audio, AVPlaybackStatus } from 'expo-av';

class AudioEngine {
  private sound: Audio.Sound | null = null;
  private isInitialized: boolean = false;
  private onStatusUpdateCallback: ((status: AVPlaybackStatus) => void) | null = null;
  private currentOperationId: number = 0;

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
    } catch (err) {
      console.warn('Audio mode config warning:', err);
    }
  }

  setOnStatusUpdate(callback: (status: AVPlaybackStatus) => void) {
    this.onStatusUpdateCallback = callback;
    if (this.sound) {
      this.sound.setOnPlaybackStatusUpdate(callback);
    }
  }

  async playStream(audioUrl: string) {
    const operationId = ++this.currentOperationId;
    await this.init();
    if (operationId !== this.currentOperationId) return;

    // Immediately stop and unload any previous sound instance
    if (this.sound) {
      const prevSound = this.sound;
      this.sound = null;
      try {
        await prevSound.stopAsync();
        await prevSound.unloadAsync();
      } catch (e) {
        // Ignore cleanup errors on previous sound
      }
    }
    if (operationId !== this.currentOperationId) return;

    const extensionHint = audioUrl.includes('.webm') ? 'webm' : 'mp4';
    const isGoogleVideo = audioUrl.includes('googlevideo.com');
    const headers = isGoogleVideo
      ? {
          'User-Agent':
            'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
        }
      : undefined;

    const safeStatusUpdate = (status: AVPlaybackStatus) => {
      if (this.currentOperationId === operationId) {
        this.onStatusUpdateCallback?.(status);
      }
    };

    // Try playing with appropriate extension hint for ExoPlayer
    try {
      const { sound } = await Audio.Sound.createAsync(
        {
          uri: audioUrl,
          overrideFileExtensionAndroid: extensionHint,
          headers,
        },
        { shouldPlay: true, progressUpdateIntervalMillis: 500 },
        safeStatusUpdate,
      );

      // Verify no newer playback operation or stop was initiated while createAsync was awaiting
      if (operationId !== this.currentOperationId) {
        console.log('[AudioEngine] Aborting orphaned sound instance from stale operation:', operationId);
        try {
          await sound.stopAsync();
          await sound.unloadAsync();
        } catch {}
        return;
      }

      this.sound = sound;
      return;
    } catch (firstErr) {
      if (operationId !== this.currentOperationId) return;
      console.warn('Playback with extension hint failed, trying raw URI:', firstErr);
    }

    if (operationId !== this.currentOperationId) return;

    // Fallback: raw URI without extension override
    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl, headers },
        { shouldPlay: true, progressUpdateIntervalMillis: 500 },
        safeStatusUpdate,
      );

      if (operationId !== this.currentOperationId) {
        console.log('[AudioEngine] Aborting orphaned fallback sound instance from stale operation:', operationId);
        try {
          await sound.stopAsync();
          await sound.unloadAsync();
        } catch {}
        return;
      }

      this.sound = sound;
    } catch (fallbackErr) {
      if (operationId !== this.currentOperationId) return;
      throw fallbackErr;
    }
  }

  async resume() {
    if (this.sound) {
      await this.sound.playAsync();
    }
  }

  async pause() {
    if (this.sound) {
      await this.sound.pauseAsync();
    }
  }

  async seekTo(positionMillis: number) {
    if (this.sound) {
      await this.sound.setPositionAsync(positionMillis);
    }
  }

  async stop() {
    // Increment operation ID to cancel any in-flight createAsync attempts
    this.currentOperationId++;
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
