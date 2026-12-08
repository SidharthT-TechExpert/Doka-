import axios from 'axios';
import { Platform } from 'react-native';

// Production Doka API or local development URL
const PROD_API_URL = 'https://dokapi.sidhartht.online';
const LOCAL_DEV_URL = Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';

// Configurable via EXPO_PUBLIC_API_URL or defaults to production API
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL || PROD_API_URL || LOCAL_DEV_URL;

// Inject DNS + TLS preconnect hints on Web so first API & artwork requests start faster
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  try {
    const origins = [
      BASE_URL,
      'https://i.ytimg.com',
      'https://lh3.googleusercontent.com',
    ];
    for (const origin of origins) {
      if (origin && !document.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
        const link = document.createElement('link');
        link.rel = 'preconnect';
        link.href = origin;
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }
    }
  } catch {}
}

const api = axios.create({
  baseURL: `${BASE_URL}/api`,
  timeout: 15000,
});

// Fast synchronous browser storage helpers (Web Stale-While-Revalidate instant startup)
const CACHE_KEY_PLAYLISTS = 'doka_swr_playlists_v1';
const CACHE_KEY_TOP_TRACKS = 'doka_swr_top_tracks_v1';
const CACHE_KEY_RECENT_HISTORY = 'doka_swr_history_v1';
const CACHE_KEY_SEARCH_PREFIX = 'doka_swr_search_v1_';

function readWebCache<T>(key: string): { data: T; timestamp: number } | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.data) return parsed;
  } catch {}
  return null;
}

function writeWebCache<T>(key: string, data: T): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {}
}

export interface TrackData {
  _id?: string;
  youtubeId: string;
  id?: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  durationFormatted: string;
  thumbnailUrl: string;
  cachedAudioUrl?: string;
  sourceType?: 'youtube' | 'upload';
  mimeType?: string;
  fileSize?: number;
}

export const isUploadedTrack = (track?: Partial<TrackData> | null): boolean =>
  !!track &&
  (track.sourceType === 'upload' ||
    Boolean(track.youtubeId?.startsWith('upload_')) ||
    Boolean(track.cachedAudioUrl?.includes('/api/tracks/media/')));

export const getUploadedTrackMediaUrl = (track: Partial<TrackData> | string): string => {
  if (typeof track === 'string') {
    return `${BASE_URL}/api/tracks/media/${track}`;
  }
  const cached = track.cachedAudioUrl || '';
  if (cached.startsWith('http://') || cached.startsWith('https://')) {
    return cached;
  }
  if (cached.startsWith('/')) {
    return `${BASE_URL}${cached}`;
  }
  const id = track.youtubeId || track.id || track._id || '';
  return `${BASE_URL}/api/tracks/media/${id}`;
};

const uploadedTracksChangedListeners = new Set<() => void>();
const notifyUploadedTracksChanged = () => {
  uploadedTracksChangedListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
};

export interface PlaylistData {
  _id: string;
  title: string;
  description: string;
  coverUrl: string;
  youtubePlaylistId?: string;
  trackCount: number;
  tracks: TrackData[];
  isFavorite: boolean;
}

// In-memory cache for resolved direct YouTube audio stream URLs
const directAudioCache = new Map<string, { url: string; expiresAt: number }>();
// In-memory stream URL cache for instant playback on slow networks
const streamUrlCache = new Map<string, { data: { url: string; bitrate: number; duration: number }; timestamp: number }>();

// High-speed response caching + request deduplication for instantaneous navigation
const searchCache = new Map<string, { data: TrackData[]; timestamp: number }>();
const playlistDetailCache = new Map<string, { data: PlaylistData; timestamp: number }>();
const relatedTracksCache = new Map<string, { data: TrackData[]; timestamp: number }>();

let playlistsCache: { data: PlaylistData[]; timestamp: number } | null = readWebCache<PlaylistData[]>(CACHE_KEY_PLAYLISTS);
let topTracksCache: { data: TrackData[]; timestamp: number } | null = readWebCache<TrackData[]>(CACHE_KEY_TOP_TRACKS);
let recentHistoryCache: { data: TrackData[]; timestamp: number } | null = readWebCache<TrackData[]>(CACHE_KEY_RECENT_HISTORY);

let playlistsInFlight: Promise<PlaylistData[]> | null = null;
let topTracksInFlight: Promise<TrackData[]> | null = null;
let historyInFlight: Promise<TrackData[]> | null = null;
const searchInFlight = new Map<string, Promise<TrackData[]>>();

const playlistChangeListeners = new Set<() => void>();

const notifyPlaylistsChanged = () => {
  playlistChangeListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
};

const clearPlaylistsCacheAll = () => {
  playlistsCache = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(CACHE_KEY_PLAYLISTS);
    } catch {}
  }
};

const clearAllPlaybackAndPlaylistCaches = () => {
  clearPlaylistsCacheAll();
  playlistDetailCache.clear();
  streamUrlCache.clear();
  directAudioCache.clear();
  relatedTracksCache.clear();
  topTracksCache = null;
  recentHistoryCache = null;
  searchCache.clear();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(CACHE_KEY_TOP_TRACKS);
      window.localStorage.removeItem(CACHE_KEY_RECENT_HISTORY);
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(CACHE_KEY_SEARCH_PREFIX)) {
          window.localStorage.removeItem(k);
        }
      }
    } catch {}
  }
};

const isStreamDurationMismatch = (targetDuration?: number, resolvedDuration?: number): boolean => {
  if (!targetDuration || targetDuration <= 0 || !resolvedDuration || resolvedDuration <= 0) {
    return false;
  }
  const diff = targetDuration - resolvedDuration;
  return diff > 95 || diff < -120;
};

export const MusicApi = {
  subscribePlaylistsChanged: (listener: () => void): (() => void) => {
    playlistChangeListeners.add(listener);
    return () => {
      playlistChangeListeners.delete(listener);
    };
  },
  // Instant synchronous cache readers for 0ms initial UI render
  getCachedPlaylistsSync: (): PlaylistData[] => playlistsCache?.data || [],
  getCachedTopTracksSync: (): TrackData[] => topTracksCache?.data || [],
  getCachedRecentHistorySync: (): TrackData[] => recentHistoryCache?.data || [],
  getCachedSearchSync: (query: string): TrackData[] | null => {
    const key = query.trim().toLowerCase();
    const mem = searchCache.get(key);
    if (mem?.data) return mem.data;
    const disk = readWebCache<TrackData[]>(`${CACHE_KEY_SEARCH_PREFIX}${key}`);
    if (disk?.data) {
      searchCache.set(key, disk);
      return disk.data;
    }
    return null;
  },

  // Search YouTube Music with persistent SWR cache & in-flight deduplication
  search: async (query: string): Promise<TrackData[]> => {
    const key = query.trim().toLowerCase();
    const cached = searchCache.get(key) || readWebCache<TrackData[]>(`${CACHE_KEY_SEARCH_PREFIX}${key}`);
    if (cached && Date.now() - cached.timestamp < 300000) {
      searchCache.set(key, cached);
      return cached.data;
    }
    const existing = searchInFlight.get(key);
    if (existing) return existing;

    const req = api
      .get('/youtube/search', { params: { q: query } })
      .then((res) => {
        if (res.data && Array.isArray(res.data)) {
          searchCache.set(key, { data: res.data, timestamp: Date.now() });
          writeWebCache(`${CACHE_KEY_SEARCH_PREFIX}${key}`, res.data);
        }
        return res.data;
      })
      .finally(() => {
        searchInFlight.delete(key);
      });

    searchInFlight.set(key, req);
    return req;
  },

  // Get direct stream URL from backend (with in-memory cache for 0ms transitions on low internet)
  getStreamUrl: async (videoId: string, duration?: number): Promise<{ url: string; bitrate: number; duration: number }> => {
    const cached = streamUrlCache.get(videoId);
    if (cached && Date.now() - cached.timestamp < 1800000) {
      if (!isStreamDurationMismatch(duration, cached.data?.duration)) {
        return cached.data;
      }
      streamUrlCache.delete(videoId);
    }
    const res = await api.get(`/youtube/stream/${videoId}`, {
      params: duration ? { d: duration } : undefined,
      timeout: duration && duration > 900 ? 12000 : 8000,
    });
    if (isStreamDurationMismatch(duration, res.data?.duration)) {
      throw new Error(`Stream duration mismatch (${res.data?.duration}s vs expected ${duration}s)`);
    }
    if (res.data?.url) {
      streamUrlCache.set(videoId, { data: res.data, timestamp: Date.now() });
    }
    return res.data;
  },

  // Get stream proxy URL (for streaming directly through backend)
  getProxyStreamUrl: (videoId: string, duration?: number): string => {
    const query = duration && duration > 0 ? `?d=${Math.round(duration)}` : '';
    return `${BASE_URL}/api/youtube/proxy/${videoId}${query}`;
  },

  // Resolve direct unthrottled audio stream URL directly on client device
  // (Bypasses datacenter bot blocks by streaming directly through client's residential/mobile network)
  getDirectAudioUrl: async (
    videoId: string,
    forceFresh = false,
    expectedDuration?: number,
  ): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return null;
    }

    if (!forceFresh) {
      const cached = directAudioCache.get(videoId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
      }
    } else {
      directAudioCache.delete(videoId);
    }

    const clients = [
      {
        client: {
          clientName: 'IOS',
          clientVersion: '20.11.6',
          deviceModel: 'iPhone10,4',
          osName: 'iOS',
          osVersion: '16.7.7.20H330',
          hl: 'en',
          gl: 'IN',
          utcOffsetMinutes: 330,
        },
        userAgent: 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
      },
      {
        client: {
          clientName: 'ANDROID_VR',
          clientVersion: '1.60.19',
          deviceModel: 'Quest 3',
          osName: 'Android',
          osVersion: '12L',
          androidSdkVersion: 32,
          hl: 'en',
          gl: 'IN',
          utcOffsetMinutes: 330,
        },
        userAgent: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      },
    ];

    for (const cfg of clients) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);

        const response = await fetch(
          'https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': cfg.userAgent,
            },
            body: JSON.stringify({
              context: { client: cfg.client },
              videoId,
            }),
            signal: controller.signal,
          },
        );
        clearTimeout(timer);

        if (response.ok) {
          const data = await response.json();
          const parsedDuration = parseInt(data?.videoDetails?.lengthSeconds || '0', 10);
          if (isStreamDurationMismatch(expectedDuration, parsedDuration)) {
            continue;
          }

          const formats = data?.streamingData?.adaptiveFormats?.filter(
            (f: any) => f.mimeType?.includes('audio') && f.url,
          );

          if (formats && formats.length > 0) {
            // Prefer AAC MP4 (audio/mp4) for universal Android/iOS seeking & offline playback compatibility
            formats.sort((a: any, b: any) => {
              const aMp4 = (a.mimeType || '').includes('audio/mp4') ? 1 : 0;
              const bMp4 = (b.mimeType || '').includes('audio/mp4') ? 1 : 0;
              if (aMp4 !== bMp4) return bMp4 - aMp4;
              return (b.bitrate || 0) - (a.bitrate || 0);
            });
            const directUrl = formats[0].url;
            directAudioCache.set(videoId, { url: directUrl, expiresAt: Date.now() + 5 * 3600 * 1000 });
            return directUrl;
          }
        }
      } catch (err: any) {
        console.warn(`Direct stream (${cfg.client.clientName}) resolution fallback:`, err?.message);
      }
    }

    return null;
  },

  // Import a YouTube / YouTube Music playlist into MongoDB
  importPlaylist: async (urlOrId: string): Promise<PlaylistData> => {
    const res = await api.post('/playlists/import', { urlOrId }, { timeout: 60000 });
    clearAllPlaybackAndPlaylistCaches();
    notifyPlaylistsChanged();
    return res.data;
  },

  // Fetch all saved playlists (SWR cache + in-flight deduplication so Sidebar & Home share 1 call)
  getPlaylists: async (forceFresh = false): Promise<PlaylistData[]> => {
    if (!forceFresh && playlistsCache && Date.now() - playlistsCache.timestamp < 60000) {
      return playlistsCache.data;
    }
    if (!forceFresh && playlistsInFlight) {
      return playlistsInFlight;
    }

    const req = api
      .get('/playlists')
      .then((res) => {
        if (res.data && Array.isArray(res.data)) {
          playlistsCache = { data: res.data, timestamp: Date.now() };
          writeWebCache(CACHE_KEY_PLAYLISTS, res.data);
        }
        return res.data;
      })
      .finally(() => {
        playlistsInFlight = null;
      });

    playlistsInFlight = req;
    return req;
  },

  // Invalidate playlists cache when mutations occur
  invalidatePlaylistsCache: () => {
    clearPlaylistsCacheAll();
    playlistDetailCache.clear();
  },

  // Fetch single playlist with tracks (short cache for instant repeat opens)
  getPlaylistById: async (id: string, forceFresh = false): Promise<PlaylistData> => {
    const cached = playlistDetailCache.get(id);
    if (!forceFresh && cached && Date.now() - cached.timestamp < 45000) {
      return cached.data;
    }
    const res = await api.get(`/playlists/${id}`);
    if (res.data?._id) {
      playlistDetailCache.set(id, { data: res.data, timestamp: Date.now() });
    }
    return res.data;
  },

  // Create custom playlist
  createPlaylist: async (title: string, description?: string, coverUrl?: string): Promise<PlaylistData> => {
    clearPlaylistsCacheAll();
    const res = await api.post('/playlists', { title, description, coverUrl });
    notifyPlaylistsChanged();
    return res.data;
  },

  // Add track to playlist
  addTrackToPlaylist: async (
    playlistId: string,
    youtubeId: string,
    details?: { title?: string; artist?: string; duration?: number; thumbnailUrl?: string },
  ): Promise<PlaylistData> => {
    clearPlaylistsCacheAll();
    playlistDetailCache.delete(playlistId);
    const res = await api.post(`/playlists/${playlistId}/tracks`, { youtubeId, ...details });
    notifyPlaylistsChanged();
    return res.data;
  },

  // Remove track from playlist
  removeTrackFromPlaylist: async (playlistId: string, trackIdOrYtId: string): Promise<PlaylistData> => {
    clearPlaylistsCacheAll();
    playlistDetailCache.delete(playlistId);
    const res = await api.delete(`/playlists/${playlistId}/tracks/${trackIdOrYtId}`);
    notifyPlaylistsChanged();
    return res.data;
  },

  // Reorder tracks in a playlist
  reorderPlaylistTracks: async (playlistId: string, trackIds: string[]): Promise<PlaylistData> => {
    clearPlaylistsCacheAll();
    playlistDetailCache.delete(playlistId);
    const res = await api.put(`/playlists/${playlistId}/reorder`, { trackIds });
    notifyPlaylistsChanged();
    return res.data;
  },

  // Delete playlist & purge all client caches so stale songs/playlists are never reused
  deletePlaylist: async (playlistId: string): Promise<any> => {
    const res = await api.delete(`/playlists/${playlistId}`);
    clearAllPlaybackAndPlaylistCaches();
    notifyPlaylistsChanged();
    return res.data;
  },

  // Toggle playlist favorite
  togglePlaylistFavorite: async (playlistId: string): Promise<PlaylistData> => {
    clearPlaylistsCacheAll();
    playlistDetailCache.delete(playlistId);
    const res = await api.patch(`/playlists/${playlistId}/favorite`);
    notifyPlaylistsChanged();
    return res.data;
  },

  // Get popular / top tracks from MongoDB (SWR cache + deduplication)
  getTopTracks: async (forceFresh = false): Promise<TrackData[]> => {
    if (!forceFresh && topTracksCache && Date.now() - topTracksCache.timestamp < 60000) {
      return topTracksCache.data;
    }
    if (!forceFresh && topTracksInFlight) {
      return topTracksInFlight;
    }
    const req = api
      .get('/tracks/top')
      .then((res) => {
        if (res.data && Array.isArray(res.data)) {
          topTracksCache = { data: res.data, timestamp: Date.now() };
          writeWebCache(CACHE_KEY_TOP_TRACKS, res.data);
        }
        return res.data;
      })
      .finally(() => {
        topTracksInFlight = null;
      });
    topTracksInFlight = req;
    return req;
  },

  // Log track play session
  logPlay: async (youtubeId: string, duration: number = 0, completed: boolean = false) => {
    return api.post('/history', { youtubeId, duration, completed });
  },

  // Get recently played tracks from backend history (SWR cache + deduplication)
  getRecentHistory: async (limit: number = 20): Promise<TrackData[]> => {
    if (recentHistoryCache && Date.now() - recentHistoryCache.timestamp < 45000) {
      return recentHistoryCache.data;
    }
    if (historyInFlight) return historyInFlight;

    const req = api
      .get('/history', { params: { limit } })
      .then((res) => {
        if (!Array.isArray(res.data)) return [];
        const seen = new Set<string>();
        const tracks: TrackData[] = [];
        for (const entry of res.data) {
          const t = entry?.track || entry;
          const ytId = t?.youtubeId || t?.id;
          if (t && ytId && !seen.has(ytId)) {
            seen.add(ytId);
            tracks.push(t);
          }
        }
        recentHistoryCache = { data: tracks, timestamp: Date.now() };
        writeWebCache(CACHE_KEY_RECENT_HISTORY, tracks);
        return tracks;
      })
      .catch(() => recentHistoryCache?.data || [])
      .finally(() => {
        historyInFlight = null;
      });

    historyInFlight = req;
    return req;
  },

  // Get lyrics
  getLyrics: async (videoId: string): Promise<{ plainLyrics: string | null }> => {
    if (!videoId || videoId.startsWith('upload_')) {
      return { plainLyrics: null };
    }
    const res = await api.get(`/youtube/lyrics/${videoId}`);
    return res.data;
  },

  // Get track metadata by YouTube or Mongo ID
  getTrack: async (id: string): Promise<TrackData> => {
    const res = await api.get(`/tracks/${id}`);
    return res.data;
  },

  // List user-uploaded tracks stored in MongoDB
  getUploadedTracks: async (): Promise<TrackData[]> => {
    const res = await api.get('/tracks/uploaded');
    return Array.isArray(res.data) ? res.data : [];
  },

  // Subscribe to uploaded tracks changes
  subscribeUploadedTracksChanged: (listener: () => void): (() => void) => {
    uploadedTracksChangedListeners.add(listener);
    return () => {
      uploadedTracksChangedListeners.delete(listener);
    };
  },

  // Upload an audio or video file with custom title into MongoDB
  uploadTrack: async (params: {
    file: any;
    fileName?: string;
    mimeType?: string;
    title: string;
    artist?: string;
    duration?: number;
    playlistId?: string;
    onProgress?: (percent: number) => void;
  }): Promise<TrackData> => {
    const formData = new FormData();
    if (Platform.OS === 'web') {
      formData.append('file', params.file);
    } else {
      formData.append('file', {
        uri: params.file?.uri || params.file,
        name: params.fileName || params.file?.name || 'upload.mp3',
        type: params.mimeType || params.file?.mimeType || params.file?.type || 'audio/mpeg',
      } as any);
    }

    formData.append('title', params.title.trim());
    if (params.artist?.trim()) {
      formData.append('artist', params.artist.trim());
    }
    if (params.duration && params.duration > 0) {
      formData.append('duration', String(Math.round(params.duration)));
    }
    if (params.playlistId?.trim()) {
      formData.append('playlistId', params.playlistId.trim());
    }

    const res = await api.post('/tracks/upload', formData, {
      timeout: 180000,
      ...(Platform.OS !== 'web' ? { transformRequest: (data) => data } : {}),
      onUploadProgress: (progressEvent) => {
        if (params.onProgress && progressEvent.total) {
          const pct = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
          params.onProgress(pct);
        }
      },
    });

    clearPlaylistsCacheAll();
    playlistDetailCache.clear();
    notifyPlaylistsChanged();
    notifyUploadedTracksChanged();
    return res.data;
  },

  // Delete an uploaded track from MongoDB
  deleteUploadedTrack: async (youtubeId: string): Promise<{ deleted: boolean; youtubeId: string }> => {
    const res = await api.delete(`/tracks/uploaded/${encodeURIComponent(youtubeId)}`);
    clearPlaylistsCacheAll();
    playlistDetailCache.clear();
    notifyPlaylistsChanged();
    notifyUploadedTracksChanged();
    return res.data;
  },

  // Get related / auto-mix tracks like YouTube Music (cached per track ID)
  getRelatedTracks: async (videoId: string): Promise<TrackData[]> => {
    if (!videoId || videoId.startsWith('upload_')) {
      return [];
    }
    const cached = relatedTracksCache.get(videoId);
    if (cached && Date.now() - cached.timestamp < 300000) {
      return cached.data;
    }
    try {
      const res = await api.get(`/youtube/playlist/${videoId}`);
      const tracks = res.data?.tracks || [];
      if (tracks.length > 0) {
        relatedTracksCache.set(videoId, { data: tracks, timestamp: Date.now() });
      }
      return tracks;
    } catch {
      return [];
    }
  },
};
