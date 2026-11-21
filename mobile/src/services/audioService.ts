import { Audio, AVPlaybackStatus } from 'expo-av';

class AudioEngine {
  private sound: Audio.Sound | null = null;
  private isInitialized: boolean = false;
  private onStatusUpdateCallback: ((status: AVPlaybackStatus) => void) | null = null;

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
    await this.init();

    if (this.sound) {
      try {
        await this.sound.stopAsync();
        await this.sound.unloadAsync();
      } catch (e) {
        // Ignore cleanup errors on previous sound
      }
      this.sound = null;
    }

    const extensionHint = audioUrl.includes('.webm') ? 'webm' : 'mp4';

    // Try playing with appropriate extension hint for ExoPlayer
    try {
      const { sound } = await Audio.Sound.createAsync(
        {
          uri: audioUrl,
          overrideFileExtensionAndroid: extensionHint,
        },
        { shouldPlay: true, progressUpdateIntervalMillis: 500 },
        this.onStatusUpdateCallback || undefined,
      );
      this.sound = sound;
      return;
    } catch (firstErr) {
      console.warn('Playback with extension hint failed, trying raw URI:', firstErr);
    }

    // Fallback: raw URI without extension override
    const { sound } = await Audio.Sound.createAsync(
      { uri: audioUrl },
      { shouldPlay: true, progressUpdateIntervalMillis: 500 },
      this.onStatusUpdateCallback || undefined,
    );
    this.sound = sound;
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
    if (this.sound) {
      try {
        await this.sound.stopAsync();
        await this.sound.unloadAsync();
      } catch {}
      this.sound = null;
    }
  }
}

export const AudioService = new AudioEngine();
