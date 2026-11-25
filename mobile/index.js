import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';
import App from './App';

if (Platform.OS !== 'web') {
  try {
    const TrackPlayer = require('react-native-track-player').default;
    const { PlaybackService } = require('./src/services/playbackService');
    TrackPlayer.registerPlaybackService(() => PlaybackService);
  } catch (err) {
    console.warn('[Root] Native TrackPlayer registration skipped:', err);
  }
}

registerRootComponent(App);
