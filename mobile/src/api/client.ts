import axios from 'axios';
import { Platform } from 'react-native';

// Production Doka API or local development URL
const PROD_API_URL = 'https://dokapi.sidhartht.online';
const LOCAL_DEV_URL = Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';

// Configurable via EXPO_PUBLIC_API_URL or defaults to production API
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL || PROD_API_URL || LOCAL_DEV_URL;

const api = axios.create({
  baseURL: `${BASE_URL}/api`,
  timeout: 15000,
});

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
}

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

// High-speed response caching for instantaneous navigation (0ms UI transitions)
const searchCache = new Map<string, { data: TrackData[]; timestamp: number }>();
let playlistsCache: { data: PlaylistData[]; timestamp: number } | null = null;
let topTracksCache: { data: TrackData[]; timestamp: number } | null = null;

export const MusicApi = {
  // Search YouTube Music with in-memory caching
  search: async (query: string): Promise<TrackData[]> => {
    const key = query.trim().toLowerCase();
    const cached = searchCache.get(key);
    if (cached && Date.now() - cached.timestamp < 180000) {
      return cached.data;
    }
    const res = await api.get('/youtube/search', { params: { q: query } });
    if (res.data && Array.isArray(res.data)) {
      searchCache.set(key, { data: res.data, timestamp: Date.now() });
    }
    return res.data;
  },

  // Get direct stream URL from backend (with in-memory cache for 0ms transitions on low internet)
  getStreamUrl: async (videoId: string, duration?: number): Promise<{ url: string; bitrate: number; duration: number }> => {
    const cached = streamUrlCache.get(videoId);
    if (cached && Date.now() - cached.timestamp < 1800000) {
      return cached.data;
    }
    const res = await api.get(`/youtube/stream/${videoId}`, {
      params: duration ? { d: duration } : undefined,
      timeout: 8000,
    });
    if (res.data?.url) {
      streamUrlCache.set(videoId, { data: res.data, timestamp: Date.now() });
    }
    return res.data;
  },

  // Get stream proxy URL (for streaming directly through backend)
  getProxyStreamUrl: (videoId: string): string => {
    return `${BASE_URL}/api/youtube/proxy/${videoId}`;
  },

  // Resolve direct unthrottled audio stream URL directly on client device
  // (Bypasses datacenter bot blocks by streaming directly through client's residential/mobile network)
  getDirectAudioUrl: async (videoId: string, forceFresh = false): Promise<string | null> => {
    if (!forceFresh) {
      const cached = directAudioCache.get(videoId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
      }
    } else {
      directAudioCache.delete(videoId);
    }

    try {
      const payload = {
        context: {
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
        },
        videoId,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      const response = await fetch(
        'https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );
      clearTimeout(timer);

      if (response.ok) {
        const data = await response.json();
        const formats = data?.streamingData?.adaptiveFormats?.filter(
          (f: any) => f.mimeType?.includes('audio') && f.url,
        );

        if (formats && formats.length > 0) {
          formats.sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
          const directUrl = formats[0].url;
          directAudioCache.set(videoId, { url: directUrl, expiresAt: Date.now() + 5 * 3600 * 1000 });
          return directUrl;
        }
      }
    } catch (err: any) {
      console.warn('Direct stream resolution fallback:', err?.message);
    }

    return null;
  },

  // Import a YouTube / YouTube Music playlist into MongoDB
  importPlaylist: async (urlOrId: string): Promise<PlaylistData> => {
    const res = await api.post('/playlists/import', { urlOrId });
    return res.data;
  },

  // Fetch all saved playlists (cached for 60s for 0ms tab switching)
  getPlaylists: async (forceFresh = false): Promise<PlaylistData[]> => {
    if (!forceFresh && playlistsCache && Date.now() - playlistsCache.timestamp < 60000) {
      return playlistsCache.data;
    }
    const res = await api.get('/playlists');
    if (res.data && Array.isArray(res.data)) {
      playlistsCache = { data: res.data, timestamp: Date.now() };
    }
    return res.data;
  },

  // Invalidate playlists cache when mutations occur
  invalidatePlaylistsCache: () => {
    playlistsCache = null;
  },

  // Fetch single playlist with tracks
  getPlaylistById: async (id: string): Promise<PlaylistData> => {
    const res = await api.get(`/playlists/${id}`);
    return res.data;
  },

  // Create custom playlist
  createPlaylist: async (title: string, description?: string, coverUrl?: string): Promise<PlaylistData> => {
    playlistsCache = null;
    const res = await api.post('/playlists', { title, description, coverUrl });
    return res.data;
  },

  // Add track to playlist
  addTrackToPlaylist: async (
    playlistId: string,
    youtubeId: string,
    details?: { title?: string; artist?: string; duration?: number; thumbnailUrl?: string },
  ): Promise<PlaylistData> => {
    playlistsCache = null;
    const res = await api.post(`/playlists/${playlistId}/tracks`, { youtubeId, ...details });
    return res.data;
  },

  // Remove track from playlist
  removeTrackFromPlaylist: async (playlistId: string, trackIdOrYtId: string): Promise<PlaylistData> => {
    playlistsCache = null;
    const res = await api.delete(`/playlists/${playlistId}/tracks/${trackIdOrYtId}`);
    return res.data;
  },

  // Reorder tracks in a playlist
  reorderPlaylistTracks: async (playlistId: string, trackIds: string[]): Promise<PlaylistData> => {
    playlistsCache = null;
    const res = await api.put(`/playlists/${playlistId}/reorder`, { trackIds });
    return res.data;
  },

  // Delete playlist
  deletePlaylist: async (playlistId: string): Promise<any> => {
    playlistsCache = null;
    const res = await api.delete(`/playlists/${playlistId}`);
    return res.data;
  },

  // Toggle playlist favorite
  togglePlaylistFavorite: async (playlistId: string): Promise<PlaylistData> => {
    playlistsCache = null;
    const res = await api.patch(`/playlists/${playlistId}/favorite`);
    return res.data;
  },

  // Get popular / top tracks from MongoDB (cached for 60s)
  getTopTracks: async (forceFresh = false): Promise<TrackData[]> => {
    if (!forceFresh && topTracksCache && Date.now() - topTracksCache.timestamp < 60000) {
      return topTracksCache.data;
    }
    const res = await api.get('/tracks/top');
    if (res.data && Array.isArray(res.data)) {
      topTracksCache = { data: res.data, timestamp: Date.now() };
    }
    return res.data;
  },

  // Log track play session
  logPlay: async (youtubeId: string, duration: number = 0, completed: boolean = false) => {
    return api.post('/history', { youtubeId, duration, completed });
  },

  // Get recently played tracks from backend history
  getRecentHistory: async (limit: number = 20): Promise<TrackData[]> => {
    try {
      const res = await api.get('/history', { params: { limit } });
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
      return tracks;
    } catch {
      return [];
    }
  },

  // Get lyrics
  getLyrics: async (videoId: string): Promise<{ plainLyrics: string | null }> => {
    const res = await api.get(`/youtube/lyrics/${videoId}`);
    return res.data;
  },

  // Get track metadata by YouTube or Mongo ID
  getTrack: async (id: string): Promise<TrackData> => {
    const res = await api.get(`/tracks/${id}`);
    return res.data;
  },

  // Get related / auto-mix tracks like YouTube Music
  getRelatedTracks: async (videoId: string): Promise<TrackData[]> => {
    try {
      const res = await api.get(`/youtube/playlist/${videoId}`);
      return res.data?.tracks || [];
    } catch {
      return [];
    }
  },
};
