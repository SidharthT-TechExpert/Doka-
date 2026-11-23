import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { TrackData } from '../api/client';

const NOTIFICATION_ID = 'doga-active-playback';
const CHANNEL_ID = 'doga-music-player';

export type NotificationActionHandlers = {
  onPlayPause?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onOpen?: () => void;
};

class MediaNotificationEngine {
  private isInitialized: boolean = false;
  private handlers: NotificationActionHandlers = {};

  setHandlers(handlers: NotificationActionHandlers) {
    this.handlers = { ...this.handlers, ...handlers };
  }

  async init() {
    if (this.isInitialized) return;

    try {
      // Must set shouldPlaySound: true on Android so notification heads-up / shade is presented.
      // Sound will be silent because the dedicated channel itself has sound: null.
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
          priority: Notifications.AndroidNotificationPriority.HIGH,
        }),
      });

      // Request notification permission (critical for Android 13+)
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log('[NotificationService] Notification permission status:', finalStatus);
      }

      // Android High-Importance Playback Channel
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: 'Doga Music Playback',
          importance: Notifications.AndroidImportance.HIGH,
          enableVibrate: false,
          sound: null, // Silent so song transitions don't emit alert tones
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          bypassDnd: true,
          showBadge: false,
        });
      }

      // Media action categories (supported on iOS; gracefully handled on Android)
      if (Platform.OS === 'ios') {
        try {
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
          ]);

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
          ]);
        } catch {}
      }

      // Global response received listener for background / lockscreen actions
      Notifications.addNotificationResponseReceivedListener((response) => {
        const actionId = response.actionIdentifier;
        if (actionId === 'pause' || actionId === 'play') {
          this.handlers.onPlayPause?.();
        } else if (actionId === 'next') {
          this.handlers.onNext?.();
        } else if (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER) {
          // Tapped notification body -> bring full screen player
          this.handlers.onOpen?.();
        }
      });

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

      // Ensure permission is granted (critical on Android 13+)
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') {
        return;
      }

      const category = isPlaying
        ? 'doga-media-controls-playing'
        : 'doga-media-controls-paused';

      const stateLabel = isPlaying ? 'Now Playing' : 'Paused';
      const artist = track.artist || 'Doga Pure Audio';

      // Pass channelId inside trigger so Android assigns it immediately to the active channel
      const trigger = Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null;

      await Notifications.scheduleNotificationAsync({
        identifier: NOTIFICATION_ID,
        content: {
          title: track.title,
          subtitle: stateLabel,
          body: `${artist} • Ad-Free HQ`,
          categoryIdentifier: category,
          data: {
            trackId: track.youtubeId || (track as any).id,
            action: 'OPEN_PLAYER',
          },
          color: '#1DB954',
          sticky: isPlaying, // Ongoing while music is playing
          autoDismiss: false,
          priority: Notifications.AndroidNotificationPriority.HIGH,
        },
        trigger,
      });
    } catch (err) {
      console.warn('[NotificationService] Update error:', err);
    }
  }

  async dismiss() {
    try {
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
      await Notifications.dismissNotificationAsync(NOTIFICATION_ID).catch(() => {});
    } catch {}
  }
}

export const NotificationService = new MediaNotificationEngine();
