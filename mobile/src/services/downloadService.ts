import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TrackData, PlaylistData, MusicApi, isUploadedTrack, getUploadedTrackMediaUrl } from '../api/client';

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}doga_downloads/`;
const STORAGE_KEY_TRACKS = 'doga_downloaded_tracks_v1';
const STORAGE_KEY_PINNED = 'doga_pinned_playlists_v1';
const STORAGE_KEY_DOWNLOAD_ORDER = 'doga_download_order_v1';
const STORAGE_KEY_DOWNLOAD_SORT = 'doga_download_sort_mode_v1';

export type TrackSortMode = 'lifo' | 'fifo' | 'custom' | 'title';

export interface DownloadedTrack extends TrackData {
  localAudioUri: string;
  localArtworkUri?: string;
  downloadedAt: number;
}

class OfflineDownloadEngine {
  private downloadedMap: Map<string, DownloadedTrack> = new Map();
  private pinnedPlaylistIds: Set<string> = new Set();
  private downloadOrder: string[] = [];
  private sortMode: TrackSortMode = 'lifo';
  private isInitialized: boolean = false;
  private listeners: Set<() => void> = new Set();

  async init() {
    if (this.isInitialized) return;

    try {
      // Ensure download directory exists
      if (FileSystem.documentDirectory) {
        const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
        }
      }

      // Load downloaded tracks metadata from AsyncStorage
      const rawTracks = await AsyncStorage.getItem(STORAGE_KEY_TRACKS);
      if (rawTracks) {
        const parsed: Record<string, DownloadedTrack> = JSON.parse(rawTracks);
        // Pre-populate map immediately so offline UI is instant
        for (const [id, track] of Object.entries(parsed)) {
          this.downloadedMap.set(id, track);
        }
      }

      // Load custom download order if present
      const rawOrder = await AsyncStorage.getItem(STORAGE_KEY_DOWNLOAD_ORDER);
      if (rawOrder) {
        try {
          const parsedOrder: string[] = JSON.parse(rawOrder);
          if (Array.isArray(parsedOrder)) {
            this.downloadOrder = parsedOrder;
          }
        } catch {}
      }

      // Load sort mode preference
      const rawSort = await AsyncStorage.getItem(STORAGE_KEY_DOWNLOAD_SORT);
      if (rawSort && ['lifo', 'fifo', 'custom', 'title'].includes(rawSort)) {
        this.sortMode = rawSort as TrackSortMode;
      }

      // Load pinned playlist IDs
      const rawPinned = await AsyncStorage.getItem(STORAGE_KEY_PINNED);
      if (rawPinned) {
        const parsedIds: string[] = JSON.parse(rawPinned);
        this.pinnedPlaylistIds = new Set(parsedIds);
      }

      this.isInitialized = true;
      this.notify();
    } catch (err) {
      console.warn('[DownloadService] Init error:', err);
      this.isInitialized = true;
      this.notify();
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

  /**
   * Verify a local offline file exists and isn't a truncated chunk or mismatched short song
   * (e.g., 256KB proxy chunk or wrong 2-min match saved under a 1-hour track).
   */
  async verifyOrPurgeCorruptLocal(trackId: string, expectedDuration?: number): Promise<string | null> {
    const item = this.downloadedMap.get(trackId);
    if (!item?.localAudioUri) return null;

    try {
      const info = await FileSystem.getInfoAsync(item.localAudioUri);
      const fileSize = info.exists ? ((info as any).size || 0) : 0;
      const minExpectedBytes =
        expectedDuration && expectedDuration > 300
          ? Math.max(250000, Math.round(expectedDuration * 2000))
          : 1024;

      if (!info.exists || fileSize < minExpectedBytes) {
        console.warn(
          `[DownloadService] Purging corrupt/incomplete offline track ${trackId} (size=${fileSize}, minExpected=${minExpectedBytes})`,
        );
        await this.removeDownloadedTrack(trackId);
        return null;
      }
      return item.localAudioUri;
    } catch {
      return item.localAudioUri;
    }
  }

  getLocalArtworkUri(trackId: string): string | null {
    const item = this.downloadedMap.get(trackId);
    return item?.localArtworkUri || null;
  }

  getSortMode(): TrackSortMode {
    return this.sortMode;
  }

  async setSortMode(mode: TrackSortMode): Promise<void> {
    this.sortMode = mode;
    await AsyncStorage.setItem(STORAGE_KEY_DOWNLOAD_SORT, mode);
    this.notify();
  }

  getAllDownloadedTracks(overrideSortMode?: TrackSortMode): DownloadedTrack[] {
    const mode = overrideSortMode || this.sortMode;
    const all = Array.from(this.downloadedMap.values());

    if (mode === 'fifo') {
      // First In, First Out (Oldest downloaded first)
      return all.sort((a, b) => a.downloadedAt - b.downloadedAt);
    }

    if (mode === 'title') {
      // Alphabetical A-Z
      return all.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    }

    if (mode === 'custom' && this.downloadOrder && this.downloadOrder.length > 0) {
      // Custom drag-and-drop manual reorder
      const orderMap = new Map<string, number>();
      this.downloadOrder.forEach((id, idx) => orderMap.set(id, idx));
      return all.sort((a, b) => {
        const idA = a.youtubeId || (a as any).id || (a as any)._id || '';
        const idB = b.youtubeId || (b as any).id || (b as any)._id || '';
        const posA = orderMap.has(idA) ? orderMap.get(idA)! : 999999;
        const posB = orderMap.has(idB) ? orderMap.get(idB)! : 999999;
        if (posA !== posB) return posA - posB;
        return b.downloadedAt - a.downloadedAt;
      });
    }

    // Default 'lifo' (Last In, First Out: Most recently downloaded first)
    return all.sort((a, b) => b.downloadedAt - a.downloadedAt);
  }

  async reorderDownloadedTracks(trackIds: string[]): Promise<void> {
    this.downloadOrder = trackIds;
    this.sortMode = 'custom';
    await AsyncStorage.setItem(STORAGE_KEY_DOWNLOAD_ORDER, JSON.stringify(trackIds));
    await AsyncStorage.setItem(STORAGE_KEY_DOWNLOAD_SORT, 'custom');
    this.notify();
  }

  async downloadTrack(track: TrackData): Promise<DownloadedTrack | null> {
    await this.init();
    const trackId = track.youtubeId || (track as any).id;
    if (!trackId) return null;

    if (this.downloadedMap.has(trackId)) {
      return this.downloadedMap.get(trackId)!;
    }

    try {
      // 1. Ensure download directory exists
      if (!FileSystem.documentDirectory) {
        throw new Error('FileSystem documentDirectory not available');
      }
      const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
      }

      const sanitizedId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const targetUri = `${DOWNLOAD_DIR}${sanitizedId}.mp4`;

      // Helper to build download headers based on stream URL host
      const buildOptions = (url: string): FileSystem.DownloadOptions => {
        const isGVideo = url.includes('googlevideo.com');
        if (!isGVideo) return {};
        const ua = url.includes('c=ANDROID')
          ? 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip'
          : 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)';
        return {
          headers: {
            'User-Agent': ua,
            'Accept': '*/*',
          },
        };
      };

      const isLongTrack = Boolean(track.duration && track.duration > 900);
      const minValidBytes =
        track.duration && track.duration > 300
          ? Math.max(250000, Math.round(track.duration * 2000))
          : 1024;

      // 2. Cascade Resolution:
      // For long (>15m) tracks, skip JioSaavn CDN and prioritize full direct YouTube stream before proxy
      const candidateResolvers: Array<{ name: string; resolve: () => Promise<string | null> }> = isUploadedTrack(track)
        ? [
            {
              name: 'Uploaded Database Media Stream',
              resolve: async () => getUploadedTrackMediaUrl(track),
            },
          ]
        : isLongTrack
        ? [
            {
              name: 'Tier 1 Direct YouTube Stream',
              resolve: async () => {
                try {
                  return (await MusicApi.getDirectAudioUrl(trackId, true, track.duration)) || null;
                } catch {
                  return null;
                }
              },
            },
            {
              name: 'Tier 2 Backend Stream URL',
              resolve: async () => {
                try {
                  const info = await MusicApi.getStreamUrl(trackId, track.duration);
                  return info?.url || null;
                } catch {
                  return null;
                }
              },
            },
            {
              name: 'Tier 3 Proxy Stream',
              resolve: async () => {
                try {
                  return MusicApi.getProxyStreamUrl(trackId, track.duration);
                } catch {
                  return null;
                }
              },
            },
          ]
        : [
            {
              name: 'Tier 1 CDN Stream (160kbps optimized)',
              resolve: async () => {
                try {
                  const info = await MusicApi.getStreamUrl(trackId, track.duration);
                  if (!info?.url) return null;
                  return info.url.replace('_320.mp4', '_160.mp4').replace('_320.m4a', '_160.m4a');
                } catch {
                  return null;
                }
              },
            },
            {
              name: 'Tier 1 CDN Stream (320kbps fallback)',
              resolve: async () => {
                try {
                  const info = await MusicApi.getStreamUrl(trackId, track.duration);
                  return info?.url || null;
                } catch {
                  return null;
                }
              },
            },
            {
              name: 'Tier 2 Direct YouTube Stream',
              resolve: async () => {
                try {
                  return (await MusicApi.getDirectAudioUrl(trackId, true, track.duration)) || null;
                } catch {
                  return null;
                }
              },
            },
            {
              name: 'Tier 3 Proxy Stream',
              resolve: async () => {
                try {
                  return MusicApi.getProxyStreamUrl(trackId, track.duration);
                } catch {
                  return null;
                }
              },
            },
          ];

      let successfulUri: string | null = null;

      for (const candidate of candidateResolvers) {
        try {
          const url = await candidate.resolve();
          if (!url) continue;

          console.log(`[DownloadService] Attempting ${candidate.name} for ${trackId}:`, url.substring(0, 60));

          // Clean up any stale partial file before downloading
          await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});

          const downloadRes = await FileSystem.downloadAsync(url, targetUri, buildOptions(url));

          if (downloadRes.status === 200 || downloadRes.status === 206) {
            const fileInfo = await FileSystem.getInfoAsync(targetUri);
            const actualSize = fileInfo.exists ? ((fileInfo as any).size || 0) : 0;
            if (fileInfo.exists && actualSize >= minValidBytes) {
              successfulUri = downloadRes.uri;
              console.log(`[DownloadService] Successfully downloaded ${trackId} via ${candidate.name} (${actualSize} bytes)`);
              break;
            }
            console.warn(
              `[DownloadService] Rejected incomplete download from ${candidate.name} (${actualSize} bytes < min ${minValidBytes})`,
            );
          } else {
            console.warn(`[DownloadService] ${candidate.name} returned status ${downloadRes.status}, trying next tier`);
          }
        } catch (candidateErr) {
          console.warn(`[DownloadService] ${candidate.name} download failed for ${trackId}:`, candidateErr);
        }
      }

      if (!successfulUri) {
        await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
        throw new Error('All download resolution tiers failed for track');
      }

      // 3. Download artwork thumbnail for offline display
      let localArtworkUri: string | undefined;
      try {
        const artworkTargetUri = `${DOWNLOAD_DIR}${sanitizedId}.jpg`;
        const artworkUrls = [
          track.thumbnailUrl,
          !isUploadedTrack(track) && /^[a-zA-Z0-9_-]{11}$/.test(trackId)
            ? `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg`
            : undefined,
        ].filter(Boolean);

        for (const artUrl of artworkUrls) {
          try {
            await FileSystem.deleteAsync(artworkTargetUri, { idempotent: true }).catch(() => {});
            const artRes = await FileSystem.downloadAsync(artUrl!, artworkTargetUri);
            if ((artRes.status === 200 || artRes.status === 206)) {
              const artInfo = await FileSystem.getInfoAsync(artworkTargetUri);
              if (artInfo.exists && (artInfo as any).size > 500) {
                localArtworkUri = artRes.uri;
                break;
              }
            }
          } catch { /* try next artwork URL */ }
        }
      } catch (artErr) {
        console.warn('[DownloadService] Artwork download failed (non-critical):', artErr);
      }

      // 4. Save to local state and AsyncStorage
      const downloadedTrack: DownloadedTrack = {
        ...track,
        localAudioUri: successfulUri,
        localArtworkUri,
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
      if (item.localArtworkUri) {
        await FileSystem.deleteAsync(item.localArtworkUri, { idempotent: true });
      }
    } catch (err) {
      console.warn('[DownloadService] Delete file error:', err);
    }

    this.downloadedMap.delete(trackId);
    if (this.downloadOrder && this.downloadOrder.length > 0) {
      this.downloadOrder = this.downloadOrder.filter((id) => id !== trackId);
      AsyncStorage.setItem(STORAGE_KEY_DOWNLOAD_ORDER, JSON.stringify(this.downloadOrder)).catch(() => {});
    }
    await this.persistTracks();
    return true;
  }

  async removeAllDownloads(): Promise<void> {
    await this.init();
    for (const item of this.downloadedMap.values()) {
      try {
        await FileSystem.deleteAsync(item.localAudioUri, { idempotent: true });
        if (item.localArtworkUri) {
          await FileSystem.deleteAsync(item.localArtworkUri, { idempotent: true });
        }
      } catch {}
    }
    this.downloadedMap.clear();
    this.downloadOrder = [];
    await AsyncStorage.removeItem(STORAGE_KEY_DOWNLOAD_ORDER);
    await AsyncStorage.removeItem(STORAGE_KEY_TRACKS);
    this.notify();
  }

  async getStorageSizeFormatted(): Promise<string> {
    await this.init();
    let totalBytes = 0;
    for (const item of this.downloadedMap.values()) {
      try {
        const info = await FileSystem.getInfoAsync(item.localAudioUri);
        if (info.exists && (info as any).size) {
          totalBytes += (info as any).size;
        }
      } catch {}
    }
    const mb = (totalBytes / (1024 * 1024)).toFixed(1);
    return `~${mb} MB`;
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
