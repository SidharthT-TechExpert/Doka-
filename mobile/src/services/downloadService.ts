import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TrackData, PlaylistData, MusicApi } from '../api/client';

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}doga_downloads/`;
const STORAGE_KEY_TRACKS = 'doga_downloaded_tracks_v1';
const STORAGE_KEY_PINNED = 'doga_pinned_playlists_v1';

export interface DownloadedTrack extends TrackData {
  localAudioUri: string;
  downloadedAt: number;
}

class OfflineDownloadEngine {
  private downloadedMap: Map<string, DownloadedTrack> = new Map();
  private pinnedPlaylistIds: Set<string> = new Set();
  private isInitialized: boolean = false;
  private listeners: Set<() => void> = new Set();

  async init() {
    if (this.isInitialized) return;

    try {
      // Ensure download directory exists
      const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
      }

      // Load downloaded tracks metadata from AsyncStorage
      const rawTracks = await AsyncStorage.getItem(STORAGE_KEY_TRACKS);
      if (rawTracks) {
        const parsed: Record<string, DownloadedTrack> = JSON.parse(rawTracks);
        // Verify files actually exist on disk
        for (const [id, track] of Object.entries(parsed)) {
          const fileInfo = await FileSystem.getInfoAsync(track.localAudioUri);
          if (fileInfo.exists) {
            this.downloadedMap.set(id, track);
          }
        }
      }

      // Load pinned playlist IDs
      const rawPinned = await AsyncStorage.getItem(STORAGE_KEY_PINNED);
      if (rawPinned) {
        const parsedIds: string[] = JSON.parse(rawPinned);
        this.pinnedPlaylistIds = new Set(parsedIds);
      }

      this.isInitialized = true;
    } catch (err) {
      console.warn('[DownloadService] Init error:', err);
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((cb) => cb());
  }

  private async persistTracks() {
    const obj: Record<string, DownloadedTrack> = {};
    this.downloadedMap.forEach((val, key) => {
      obj[key] = val;
    });
    await AsyncStorage.setItem(STORAGE_KEY_TRACKS, JSON.stringify(obj));
    this.notify();
  }

  isDownloaded(trackId: string): boolean {
    return this.downloadedMap.has(trackId);
  }

  getLocalUri(trackId: string): string | null {
    const item = this.downloadedMap.get(trackId);
    return item ? item.localAudioUri : null;
  }

  getAllDownloadedTracks(): DownloadedTrack[] {
    return Array.from(this.downloadedMap.values()).sort(
      (a, b) => b.downloadedAt - a.downloadedAt
    );
  }

  async downloadTrack(track: TrackData): Promise<DownloadedTrack | null> {
    await this.init();
    const trackId = track.youtubeId || (track as any).id;
    if (!trackId) return null;

    if (this.downloadedMap.has(trackId)) {
      return this.downloadedMap.get(trackId)!;
    }

    try {
      // 1. Resolve audio stream URL: prefer 100% authentic original YouTube audio first
      let streamUrl: string | null = null;
      try {
        const directUrl = await MusicApi.getDirectAudioUrl(trackId, true);
        if (directUrl && !directUrl.includes('/proxy/')) {
          streamUrl = directUrl;
        }
      } catch {}

      if (!streamUrl) {
        try {
          const info = await MusicApi.getStreamUrl(trackId, track.duration);
          if (info?.url) streamUrl = info.url;
        } catch {}
      }

      if (!streamUrl) {
        throw new Error('Unable to resolve audio stream for download');
      }

      // 2. Ensure download directory exists
      if (!FileSystem.documentDirectory) {
        throw new Error('FileSystem documentDirectory not available');
      }
      const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
      }

      // 3. Download file to local persistent storage with matching headers for GoogleVideo
      const sanitizedId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const targetUri = `${DOWNLOAD_DIR}${sanitizedId}.mp4`;

      const buildOptions = (url: string): FileSystem.DownloadOptions => {
        const isGVideo = url.includes('googlevideo.com');
        return isGVideo
          ? {
              headers: {
                'User-Agent':
                  'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
                'Range': 'bytes=0-',
                'Accept': '*/*',
              },
            }
          : {};
      };

      let downloadRes = await FileSystem.downloadAsync(streamUrl, targetUri, buildOptions(streamUrl));

      // If initial download returned non-success, retry once with fresh client direct URL
      if (downloadRes.status !== 200 && downloadRes.status !== 206) {
        try {
          const freshDirectUrl = await MusicApi.getDirectAudioUrl(trackId, true);
          if (freshDirectUrl && freshDirectUrl !== streamUrl) {
            streamUrl = freshDirectUrl;
            downloadRes = await FileSystem.downloadAsync(streamUrl, targetUri, buildOptions(streamUrl));
          }
        } catch {}
      }

      if (downloadRes.status !== 200 && downloadRes.status !== 206) {
        throw new Error(`Download failed with HTTP status ${downloadRes.status}`);
      }

      const fileInfo = await FileSystem.getInfoAsync(targetUri);
      if (!fileInfo.exists || (fileInfo as any).size === 0) {
        throw new Error('Downloaded file is empty or corrupted');
      }

      // 4. Save to local state and AsyncStorage
      const downloadedTrack: DownloadedTrack = {
        ...track,
        localAudioUri: downloadRes.uri,
        downloadedAt: Date.now(),
      };

      this.downloadedMap.set(trackId, downloadedTrack);
      await this.persistTracks();

      return downloadedTrack;
    } catch (err: any) {
      console.warn(`[DownloadService] Failed to download track ${trackId}:`, err?.message || err);
      return null;
    }
  }

  async removeDownloadedTrack(trackId: string): Promise<boolean> {
    await this.init();
    const item = this.downloadedMap.get(trackId);
    if (!item) return false;

    try {
      await FileSystem.deleteAsync(item.localAudioUri, { idempotent: true });
    } catch (err) {
      console.warn('[DownloadService] Delete file error:', err);
    }

    this.downloadedMap.delete(trackId);
    await this.persistTracks();
    return true;
  }

  async downloadPlaylist(
    playlist: PlaylistData,
    onProgress?: (downloaded: number, total: number) => void
  ) {
    await this.init();
    const tracks = playlist.tracks || [];
    let completed = 0;

    for (const track of tracks) {
      await this.downloadTrack(track);
      completed++;
      if (onProgress) {
        onProgress(completed, tracks.length);
      }
    }
  }

  // ----------------------------------------
  // Local Pinning Management
  // ----------------------------------------
  isPinned(playlistId: string): boolean {
    return this.pinnedPlaylistIds.has(playlistId);
  }

  getPinnedPlaylistIds(): string[] {
    return Array.from(this.pinnedPlaylistIds);
  }

  async togglePin(playlistId: string): Promise<boolean> {
    await this.init();
    let isNowPinned = false;
    if (this.pinnedPlaylistIds.has(playlistId)) {
      this.pinnedPlaylistIds.delete(playlistId);
    } else {
      this.pinnedPlaylistIds.add(playlistId);
      isNowPinned = true;
    }

    await AsyncStorage.setItem(
      STORAGE_KEY_PINNED,
      JSON.stringify(Array.from(this.pinnedPlaylistIds))
    );
    this.notify();
    return isNowPinned;
  }
}

export const DownloadService = new OfflineDownloadEngine();
