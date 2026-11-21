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
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore } from '../store/playerStore';
import { PlusCircle, Sparkles, Music } from 'lucide-react-native';

export const HomeScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [topTracks, setTopTracks] = useState<TrackData[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const { playTrack } = usePlayerStore();

  const loadData = async () => {
    try {
      const [plist, tracks] = await Promise.all([
        MusicApi.getPlaylists(),
        MusicApi.getTopTracks(),
      ]);
      setPlaylists(plist);
      setTopTracks(tracks);
    } catch (err) {
      console.warn('Load home error:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <SafeAreaView style={styles.container}>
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
        {/* Top Header */}
        <View style={styles.header}>
          <Text style={styles.greeting}>{getGreeting()}</Text>
          <TouchableOpacity
            style={styles.importIcon}
            onPress={() => setShowImportModal(true)}
          >
            <PlusCircle size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Quick Grid (Top Playlists) */}
        <View style={styles.gridContainer}>
          {playlists.slice(0, 6).map((item) => (
            <TouchableOpacity
              key={item._id}
              style={styles.gridItem}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('PlaylistDetail', { playlistId: item._id })}
            >
              {item.coverUrl ? (
                <Image source={{ uri: item.coverUrl }} style={styles.gridImage} />
              ) : (
                <View style={[styles.gridImage, styles.gridFallback]}>
                  <Music size={24} color="#B3B3B3" />
                </View>
              )}
              <Text style={styles.gridText} numberOfLines={2}>
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Featured / Trending Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Your Library Songs</Text>
          <Sparkles size={18} color="#1DB954" />
        </View>

        <View style={styles.tracksList}>
          {topTracks.map((track, i) => (
            <TrackItem key={track.youtubeId || (track as any).id || i} track={track} queue={topTracks} />
          ))}
        </View>
      </ScrollView>

      {/* Import Modal */}
      <ImportPlaylistModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={(newPlaylist) => {
          loadData();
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
  scrollContent: {
    paddingBottom: 110,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 20,
  },
  greeting: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  importIcon: {
    padding: 4,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    gap: 8,
  },
  gridItem: {
    width: '48.5%',
    backgroundColor: '#282828',
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    height: 56,
  },
  gridImage: {
    width: 56,
    height: 56,
  },
  gridFallback: {
    backgroundColor: '#3E3E3E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    paddingHorizontal: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 28,
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  tracksList: {
    width: '100%',
  },
});
