import { create } from 'zustand';
import { TrackData } from '../api/client';

interface ModalState {
  isTrackModalVisible: boolean;
  selectedTrack: TrackData | null;
  playlistId?: string;
  onTrackRemoved?: (trackId: string) => void;
  openTrackModal: (track: TrackData, playlistId?: string, onTrackRemoved?: (trackId: string) => void) => void;
  closeTrackModal: () => void;
}

export const useModalStore = create<ModalState>((set) => ({
  isTrackModalVisible: false,
  selectedTrack: null,
  playlistId: undefined,
  onTrackRemoved: undefined,
  openTrackModal: (track, playlistId, onTrackRemoved) =>
    set({
      isTrackModalVisible: true,
      selectedTrack: track,
      playlistId,
      onTrackRemoved,
    }),
  closeTrackModal: () =>
    set({
      isTrackModalVisible: false,
      selectedTrack: null,
      playlistId: undefined,
      onTrackRemoved: undefined,
    }),
}));
