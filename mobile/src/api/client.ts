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

export const MusicApi = {
  // Search YouTube Music
  search: async (query: string): Promise<TrackData[]> => {
    const res = await api.get('/youtube/search', { params: { q: query } });
    return res.data;
  },

  // Get direct stream URL from backend
  getStreamUrl: async (videoId: string): Promise<{ url: string; bitrate: number; duration: number }> => {
    const res = await api.get(`/youtube/stream/${videoId}`);
    return res.data;
  },

  // Get stream proxy URL (for streaming directly through backend)
  getProxyStreamUrl: (videoId: string): string => {
    return `${BASE_URL}/api/youtube/proxy/${videoId}`;
  },

  // Import a YouTube / YouTube Music playlist into MongoDB
  importPlaylist: async (urlOrId: string): Promise<PlaylistData> => {
    const res = await api.post('/playlists/import', { urlOrId });
    return res.data;
  },

  // Fetch all saved playlists
  getPlaylists: async (): Promise<PlaylistData[]> => {
    const res = await api.get('/playlists');
    return res.data;
  },

  // Fetch single playlist with tracks
  getPlaylistById: async (id: string): Promise<PlaylistData> => {
    const res = await api.get(`/playlists/${id}`);
    return res.data;
  },

  // Get popular / top tracks from MongoDB
  getTopTracks: async (): Promise<TrackData[]> => {
    const res = await api.get('/tracks/top');
    return res.data;
  },

  // Log track play session
  logPlay: async (youtubeId: string, duration: number = 0, completed: boolean = false) => {
    return api.post('/history', { youtubeId, duration, completed });
  },

  // Get lyrics
  getLyrics: async (videoId: string): Promise<{ plainLyrics: string | null }> => {
    const res = await api.get(`/youtube/lyrics/${videoId}`);
    return res.data;
  },
};
