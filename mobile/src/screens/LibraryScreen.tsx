import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { Plus, Heart, Music, ArrowDownCircle, Pin } from 'lucide-react-native';

export const LibraryScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [downloadedCount, setDownloadedCount] = useState(0);
  const [, setPinRevision] = useState(0);

  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);

  const loadPlaylists = useCallback(async () => {
    try {
      const data = await MusicApi.getPlaylists();
      setPlaylists(data);
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    } catch (err) {
      console.warn('Library load error:', err);
    }
  }, []);

  useEffect(() => {
    loadPlaylists();

    const unsubscribe = DownloadService.subscribe(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
      setPinRevision((r) => r + 1);
    });

    return unsubscribe;
  }, [loadPlaylists]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPlaylists();
    setRefreshing(false);
  };

  const handleTogglePin = async (id: string) => {
    await DownloadService.togglePin(id);
    setPinRevision((r) => r + 1);
  };

  const isDownloadedPinned = DownloadService.isPinned('downloaded-tracks');

  // Sort playlists: Pinned to top first
  const sortedPlaylists = [...playlists].sort((a, b) => {
    const aPinned = DownloadService.isPinned(a._id);
    const bPinned = DownloadService.isPinned(b._id);
    if (aPinned && !bPinned) return -1;
    if (!aPinned && bPinned) return 1;
    return 0;
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>D</Text>
          </View>
          <Text style={styles.title}>Your Library</Text>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setShowImportModal(true)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Plus size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#1DB954"
          />
        }
      >
        {/* Offline Downloaded Music Row */}
        <TouchableOpacity
          style={styles.playlistRow}
          onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
        >
          <View style={styles.downloadedIconBox}>
            <ArrowDownCircle size={26} color="#FFFFFF" />
          </View>
          <View style={styles.playlistInfo}>
            <Text style={styles.playlistTitle}>Downloaded Music</Text>
            <Text style={styles.playlistMeta}>
              Offline Storage • {downloadedCount} songs
            </Text>
          </View>
          <TouchableOpacity
            style={styles.pinButton}
            onPress={() => handleTogglePin('downloaded-tracks')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Pin
              size={18}
              color={isDownloadedPinned ? '#1DB954' : '#4E4E4E'}
              fill={isDownloadedPinned ? '#1DB954' : 'transparent'}
            />
          </TouchableOpacity>
        </TouchableOpacity>

        {/* Liked Songs Special Row */}
        <TouchableOpacity style={styles.playlistRow}>
          <View style={styles.likedIconBox}>
            <Heart size={24} color="#FFFFFF" fill="#FFFFFF" />
          </View>
          <View style={styles.playlistInfo}>
            <Text style={styles.playlistTitle}>Liked Songs</Text>
            <Text style={styles.playlistMeta}>
              Playlist • {likedTrackIds.length} songs
            </Text>
          </View>
        </TouchableOpacity>

        {/* User & Imported Playlists from MongoDB */}
        {sortedPlaylists.map((pl) => {
          const isPinned = DownloadService.isPinned(pl._id);
          return (
            <TouchableOpacity
              key={pl._id}
              style={[styles.playlistRow, isPinned && styles.pinnedRow]}
              onPress={() => navigation.navigate('PlaylistDetail', { playlistId: pl._id })}
            >
              {pl.coverUrl ? (
                <Image source={{ uri: pl.coverUrl }} style={styles.playlistImage} />
              ) : (
                <View style={[styles.playlistImage, styles.fallbackImage]}>
                  <Music size={24} color="#B3B3B3" />
                </View>
              )}
              <View style={styles.playlistInfo}>
                <View style={styles.titleWithBadge}>
                  <Text style={styles.playlistTitle} numberOfLines={1}>
                    {pl.title}
                  </Text>
                </View>
                <Text style={styles.playlistMeta}>
                  {isPinned ? '📌 Pinned • ' : ''}Playlist • {pl.trackCount || pl.tracks?.length || 0} tracks
                </Text>
              </View>

              <TouchableOpacity
                style={styles.pinButton}
                onPress={() => handleTogglePin(pl._id)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Pin
                  size={18}
                  color={isPinned ? '#1DB954' : '#4E4E4E'}
                  fill={isPinned ? '#1DB954' : 'transparent'}
                />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ImportPlaylistModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={(newPlaylist) => {
          loadPlaylists();
          navigation.navigate('PlaylistDetail', { playlistId: newPlaylist._id });
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#000000',
    fontWeight: '800',
    fontSize: 15,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  addButton: {
    padding: 6,
  },
  scrollContent: {
    paddingBottom: 24,
    paddingHorizontal: 16,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  pinnedRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  downloadedIconBox: {
    width: 58,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#0e4429',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.3)',
  },
  likedIconBox: {
    width: 58,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#450af5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistImage: {
    width: 58,
    height: 58,
    borderRadius: 8,
  },
  fallbackImage: {
    backgroundColor: '#282828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistInfo: {
    flex: 1,
    marginLeft: 14,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playlistTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  playlistMeta: {
    color: '#8E8E93',
    fontSize: 13,
    marginTop: 4,
    fontWeight: '500',
  },
  pinButton: {
    padding: 8,
  },
});
