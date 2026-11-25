import { create } from 'zustand';
import { TrackData } from '../api/client';

export type ModalInitialView = 'main' | 'sleep' | 'playlist' | 'create_playlist' | 'orientation';

interface ModalState {
  isTrackModalVisible: boolean;
  selectedTrack: TrackData | null;
  playlistId?: string;
  initialView?: ModalInitialView;
  onTrackRemoved?: (trackId: string) => void;
  openTrackModal: (
    track: TrackData,
    playlistId?: string,
    onTrackRemoved?: (trackId: string) => void,
    initialView?: ModalInitialView
  ) => void;
  closeTrackModal: () => void;
}

export const useModalStore = create<ModalState>((set) => ({
  isTrackModalVisible: false,
  selectedTrack: null,
  playlistId: undefined,
  initialView: undefined,
  onTrackRemoved: undefined,
  openTrackModal: (track, playlistId, onTrackRemoved, initialView) =>
    set({
      isTrackModalVisible: true,
      selectedTrack: track,
      playlistId,
      onTrackRemoved,
      initialView: initialView || 'main',
    }),
  closeTrackModal: () =>
    set({
      isTrackModalVisible: false,
      selectedTrack: null,
      playlistId: undefined,
      initialView: undefined,
      onTrackRemoved: undefined,
    }),
}));
