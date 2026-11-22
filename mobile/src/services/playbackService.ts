import TrackPlayer, { Event } from 'react-native-track-player';
import { usePlayerStore } from '../store/playerStore';
import { AudioService } from './audioService';

export const PlaybackService = async function () {
  TrackPlayer.addEventListener(Event.RemotePlay, async () => {
    try {
      await AudioService.resume();
      usePlayerStore.setState({ isPlaying: true });
    } catch {}
  });

  TrackPlayer.addEventListener(Event.RemotePause, async () => {
    try {
      await AudioService.pause();
      usePlayerStore.setState({ isPlaying: false });
    } catch {}
  });

  TrackPlayer.addEventListener(Event.RemoteNext, async () => {
    try {
      await usePlayerStore.getState().nextTrack();
    } catch {}
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, async () => {
    try {
      await usePlayerStore.getState().previousTrack();
    } catch {}
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, async (event) => {
    try {
      await TrackPlayer.seekTo(event.position);
      usePlayerStore.setState({ positionMs: Math.round(event.position * 1000) });
    } catch {}
  });

  TrackPlayer.addEventListener(Event.RemoteDuck, async (event) => {
    try {
      if (event.paused) {
        await TrackPlayer.pause();
        usePlayerStore.setState({ isPlaying: false });
      } else if (event.permanent) {
        await TrackPlayer.stop();
        usePlayerStore.setState({ isPlaying: false });
      } else {
        await TrackPlayer.play();
        usePlayerStore.setState({ isPlaying: true });
      }
    } catch {}
  });
};
