import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { UpdateGate } from './src/components/UpdateGate';
import { NativeYouTubePlayerHost } from './src/components/NativeYouTubePlayerHost';
import { usePlayerStore } from './src/store/playerStore';
import { OrientationService } from './src/services/orientationService';

export default function App() {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    // Initialize orientation to follow device auto-rotate setting (native only)
    OrientationService.init().catch(() => {});

    // Lazy-require expo-notifications only on native mobile platforms
    const Notifications = require('expo-notifications');
    const subscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
      const actionId = response.actionIdentifier;
      const player = usePlayerStore.getState();

      if (actionId === 'pause' || actionId === 'play') {
        player.togglePlayPause();
      } else if (actionId === 'next') {
        player.nextTrack();
      } else if (actionId === 'stop') {
        if (player.isPlaying) {
          player.togglePlayPause();
        }
      } else if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        // User tapped the notification body -> open full-screen player
        player.setFullScreen(true);
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <UpdateGate>
        <AppNavigator />
      </UpdateGate>
      {Platform.OS !== 'web' && <NativeYouTubePlayerHost />}
    </SafeAreaProvider>
  );
}
