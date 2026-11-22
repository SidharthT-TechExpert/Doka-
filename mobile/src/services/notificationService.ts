import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { TrackData } from '../api/client';

const NOTIFICATION_ID = 'doga-active-playback';
const CHANNEL_ID = 'doga-music-player';

class MediaNotificationEngine {
  private isInitialized: boolean = false;

  async init() {
    if (this.isInitialized) return;

    try {
      // Set handler so notification presents cleanly without sound/alert interruption
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });

      // Request user permission for notifications (required on Android 13+)
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        console.log('[NotificationService] Notification permission not granted');
      }

      // Android specific setup: High-importance dedicated music channel
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: 'Doga Music Playback',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: null,
          enableVibrate: false,
          sound: null,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          bypassDnd: false,
          showBadge: false,
        });
      }

      // Register interactive media action buttons for Playing state
      await Notifications.setNotificationCategoryAsync('doga-media-controls-playing', [
        {
          identifier: 'pause',
          buttonTitle: '⏸ Pause',
          options: { opensAppToForeground: false },
        },
        {
          identifier: 'next',
          buttonTitle: '⏭ Next',
          options: { opensAppToForeground: false },
        },
        {
          identifier: 'stop',
          buttonTitle: '⏹ Stop',
          options: { opensAppToForeground: false },
        },
      ]);

      // Register interactive media action buttons for Paused state
      await Notifications.setNotificationCategoryAsync('doga-media-controls-paused', [
        {
          identifier: 'play',
          buttonTitle: '▶ Play',
          options: { opensAppToForeground: false },
        },
        {
          identifier: 'next',
          buttonTitle: '⏭ Next',
          options: { opensAppToForeground: false },
        },
        {
          identifier: 'stop',
          buttonTitle: '⏹ Stop',
          options: { opensAppToForeground: false },
        },
      ]);

      this.isInitialized = true;
    } catch (err) {
      console.warn('[NotificationService] Init error:', err);
    }
  }

  async updateNotification(track: TrackData | null, isPlaying: boolean) {
    if (!track) {
      await this.dismiss();
      return;
    }

    try {
      await this.init();

      // Dismiss prior to avoid duplicate stacking
      await Notifications.dismissNotificationAsync(NOTIFICATION_ID).catch(() => {});

      const category = isPlaying
        ? 'doga-media-controls-playing'
        : 'doga-media-controls-paused';

      const stateLabel = isPlaying ? 'Now Playing' : 'Paused';
      const artist = track.artist || 'Doga Pure Audio';

      await Notifications.scheduleNotificationAsync({
        identifier: NOTIFICATION_ID,
        content: {
          title: track.title,
          subtitle: stateLabel,
          body: `${artist} • 320K HQ`,
          categoryIdentifier: category,
          data: {
            trackId: track.youtubeId || (track as any).id,
            action: 'OPEN_PLAYER',
          },
          sound: false,
          color: '#1DB954',
          sticky: isPlaying, // Ongoing while music is playing (unswipeable)
          autoDismiss: false,
        },
        trigger: null,
      });
    } catch (err) {
      console.warn('[NotificationService] Update error:', err);
    }
  }

  async dismiss() {
    try {
      await Notifications.dismissNotificationAsync(NOTIFICATION_ID).catch(() => {});
    } catch {}
  }
}

export const NotificationService = new MediaNotificationEngine();
