import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  StatusBar,
  Alert,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MusicApi, PlaylistData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import {
  ChevronLeft,
  Heart,
  Play,
  Shuffle,
  MoreVertical,
  Music2,
  Pin,
  ArrowDownToLine,
  CheckCircle2,
} from 'lucide-react-native';

export const PlaylistDetailScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { playlistId } = route.params;
  const [playlist, setPlaylist] = useState<PlaylistData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPinned, setIsPinned] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');

  const playTrack = usePlayerStore((s) => s.playTrack);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  const loadPlaylist = useCallback(async () => {
    try {
      setLoading(true);

      // Handle offline downloaded special playlist
      if (playlistId === 'downloaded-tracks') {
        const offlineTracks = DownloadService.getAllDownloadedTracks();
        setPlaylist({
          _id: 'downloaded-tracks',
          title: 'Downloaded Music',
          description: 'High-fidelity offline tracks stored on this device',
          coverUrl: '',
          isFavorite: false,
          trackCount: offlineTracks.length,
          tracks: offlineTracks,
        });
        setIsPinned(DownloadService.isPinned('downloaded-tracks'));
        setLoading(false);
        return;
      }

      const data = await MusicApi.getPlaylistById(playlistId);
      setPlaylist(data);
      setIsPinned(DownloadService.isPinned(playlistId));
    } catch (err) {
      console.warn('Playlist detail error:', err);
    } finally {
      setLoading(false);
    }
  }, [playlistId]);

  useEffect(() => {
    loadPlaylist();

    const unsubscribe = DownloadService.subscribe(() => {
      setIsPinned(DownloadService.isPinned(playlistId));
      if (playlistId === 'downloaded-tracks') {
        const offlineTracks = DownloadService.getAllDownloadedTracks();
        setPlaylist((prev) => (prev ? { ...prev, tracks: offlineTracks, trackCount: offlineTracks.length } : null));
      }
    });

    return unsubscribe;
  }, [loadPlaylist, playlistId]);

  const handlePlayAll = () => {
    if (playlist && playlist.tracks && playlist.tracks.length > 0) {
      playTrack(playlist.tracks[0], playlist.tracks);
    }
  };

  const handleShufflePlay = () => {
    if (playlist && playlist.tracks && playlist.tracks.length > 0) {
      toggleShuffle();
      const randIdx = Math.floor(Math.random() * playlist.tracks.length);
      playTrack(playlist.tracks[randIdx], playlist.tracks);
    }
  };

  const handleTogglePin = async () => {
    const pinned = await DownloadService.togglePin(playlistId);
    setIsPinned(pinned);
  };

  const handleDownloadPlaylist = async () => {
    if (!playlist || !playlist.tracks || playlist.tracks.length === 0 || isDownloading) return;

    setIsDownloading(true);
    setDownloadProgress(`0/${playlist.tracks.length}`);

    await DownloadService.downloadPlaylist(playlist, (done, total) => {
      setDownloadProgress(`${done}/${total}`);
    });

    setIsDownloading(false);
    setDownloadProgress('');
  };

  const tracks = playlist?.tracks || [];
  const allDownloaded = tracks.length > 0 && tracks.every((t) => DownloadService.isDownloaded(t.youtubeId || (t as any).id));

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color="#1DB954" />
      </SafeAreaView>
    );
  }

  if (!playlist) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <Text style={styles.errorText}>Playlist not found</Text>
      </SafeAreaView>
    );
  }

  const renderHeader = () => (
    <>
      {/* Dynamic Gradient Top Section */}
      <LinearGradient
        colors={['#1a3d24', '#0d1f12', '#0a0a0a']}
        style={styles.heroGradient}
      >
        {/* Top Bar with Back Button */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ChevronLeft size={28} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Artwork Header */}
        <View style={styles.header}>
          {playlist?.coverUrl ? (
            <Image source={{ uri: playlist.coverUrl }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.coverFallback]}>
              <Music2 size={48} color="#888888" />
            </View>
          )}

          <Text style={styles.title}>{playlist?.title}</Text>
          {playlist?.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {playlist.description}
            </Text>
          ) : null}

          <Text style={styles.meta}>
            Doga Engine • {tracks.length} songs • 100% Ad-Free
          </Text>
        </View>
      </LinearGradient>

      {/* Action Controls Bar */}
      <View style={styles.actionsBar}>
        <View style={styles.leftActions}>
          {/* Pin to Top Button */}
          <TouchableOpacity
            style={[styles.actionIcon, isPinned && styles.actionIconPinned]}
            onPress={handleTogglePin}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Pin size={22} color={isPinned ? '#1DB954' : '#A0A0A0'} fill={isPinned ? '#1DB954' : 'transparent'} />
          </TouchableOpacity>

          {/* Download Playlist Button */}
          <TouchableOpacity
            style={styles.actionIcon}
            onPress={handleDownloadPlaylist}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            {isDownloading ? (
              <View style={styles.downloadBadge}>
                <ActivityIndicator size="small" color="#1DB954" style={{ transform: [{ scale: 0.8 }] }} />
                <Text style={styles.downloadBadgeText}>{downloadProgress}</Text>
              </View>
            ) : allDownloaded ? (
              <CheckCircle2 size={24} color="#1DB954" />
            ) : (
              <ArrowDownToLine size={24} color="#A0A0A0" />
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionIcon} onPress={handleShufflePlay}>
            <Shuffle size={22} color="#1DB954" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionIcon}>
            <MoreVertical size={22} color="#A0A0A0" />
          </TouchableOpacity>
        </View>

        <View style={styles.rightActions}>
          <TouchableOpacity
            style={styles.playButton}
            onPress={handlePlayAll}
            activeOpacity={0.88}
          >
            <Play size={26} color="#000000" fill="#000000" style={{ marginLeft: 3 }} />
          </TouchableOpacity>
        </View>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      <FlatList
        data={tracks}
        keyExtractor={(track, idx) => track.youtubeId || (track as any).id || String(idx)}
        renderItem={({ item, index }) => (
          <TrackItem
            track={item}
            index={index}
            queue={tracks}
          />
        )}
        ListHeaderComponent={renderHeader}
        initialNumToRender={15}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  heroGradient: {
    paddingBottom: 16,
  },
  navBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 6,
  },
  cover: {
    width: 210,
    height: 210,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 12,
    backgroundColor: '#1e1e1e',
  },
  coverFallback: {
    backgroundColor: '#282828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 20,
    letterSpacing: -0.4,
  },
  description: {
    color: '#B3B3B3',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  meta: {
    color: '#1DB954',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
    letterSpacing: 0.2,
  },
  actionsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 12,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  actionIcon: {
    padding: 6,
  },
  actionIconPinned: {
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    borderRadius: 18,
  },
  downloadBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  downloadBadgeText: {
    color: '#1DB954',
    fontSize: 12,
    fontWeight: '700',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  playButton: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1DB954',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
  },
  trackList: {
    marginTop: 6,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 16,
  },
});
