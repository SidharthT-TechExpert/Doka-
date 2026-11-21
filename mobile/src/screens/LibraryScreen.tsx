import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore } from '../store/playerStore';
import { Plus, Heart, Music } from 'lucide-react-native';

export const LibraryScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const { likedTrackIds } = usePlayerStore();

  const loadPlaylists = async () => {
    try {
      const data = await MusicApi.getPlaylists();
      setPlaylists(data);
    } catch (err) {
      console.warn('Library load error:', err);
    }
  };

  useEffect(() => {
    loadPlaylists();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPlaylists();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>U</Text>
          </View>
          <Text style={styles.title}>Your Library</Text>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setShowImportModal(true)}
        >
          <Plus size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#1DB954"
          />
        }
      >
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
        {playlists.map((pl) => (
          <TouchableOpacity
            key={pl._id}
            style={styles.playlistRow}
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
              <Text style={styles.playlistTitle} numberOfLines={1}>
                {pl.title}
              </Text>
              <Text style={styles.playlistMeta}>
                Playlist • {pl.trackCount || pl.tracks?.length || 0} tracks
              </Text>
            </View>
          </TouchableOpacity>
        ))}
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
    backgroundColor: '#121212',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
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
    backgroundColor: '#535353',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  addButton: {
    padding: 6,
  },
  scrollContent: {
    paddingBottom: 120,
    paddingHorizontal: 16,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  likedIconBox: {
    width: 58,
    height: 58,
    borderRadius: 6,
    backgroundColor: '#450af5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistImage: {
    width: 58,
    height: 58,
    borderRadius: 6,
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
  playlistTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  playlistMeta: {
    color: '#B3B3B3',
    fontSize: 13,
    marginTop: 4,
  },
});
