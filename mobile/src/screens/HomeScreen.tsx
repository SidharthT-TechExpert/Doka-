import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  StatusBar,
  Platform,
} from 'react-native';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { HomeSkeleton } from '../components/HomeSkeleton';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore } from '../store/playerStore';
import { PlusCircle, Sparkles, Music, Play, Radio, Flame, Heart } from 'lucide-react-native';

const FILTER_PILLS = ['All', 'Music', 'Relax', 'Energize', 'Malayalam', 'Workout', 'Party'];

export const HomeScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [topTracks, setTopTracks] = useState<TrackData[]>([]);
  const [selectedPill, setSelectedPill] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);

  // Selective store subscription to prevent full-screen re-renders on every playback tick
  const playTrack = usePlayerStore((s) => s.playTrack);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);

  const loadData = useCallback(async () => {
    try {
      const [plist, tracks] = await Promise.all([
        MusicApi.getPlaylists(),
        MusicApi.getTopTracks(),
      ]);
      setPlaylists(plist);
      setTopTracks(tracks);
    } catch (err) {
      console.warn('Load home error:', err);
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Filter tracks based on selected pill
  const filteredTracks = useMemo(() => {
    if (selectedPill === 'All' || selectedPill === 'Music') return topTracks;
    const term = selectedPill.toLowerCase();
    return topTracks.filter((t) => {
      const title = (t.title || '').toLowerCase();
      const artist = (t.artist || '').toLowerCase();
      return title.includes(term) || artist.includes(term);
    });
  }, [topTracks, selectedPill]);

  const renderTrackItem = useCallback(
    ({ item, index }: { item: TrackData; index: number }) => (
      <TrackItem track={item} index={index} queue={filteredTracks.length > 0 ? filteredTracks : topTracks} />
    ),
    [filteredTracks, topTracks],
  );

  const keyExtractor = useCallback(
    (item: TrackData, index: number) => item.youtubeId || (item as any).id || (item as any)._id || String(index),
    [],
  );

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: 64,
      offset: 64 * index,
      index,
    }),
    [],
  );

  const renderHeader = useMemo(() => {
    return (
      <View>
        {/* Brand & Greeting Bar */}
        <View style={styles.header}>
          <View>
            <View style={styles.brandRow}>
              <Radio size={22} color="#1DB954" strokeWidth={2.5} />
              <Text style={styles.brandName}>Doga</Text>
              <View style={styles.adFreeBadge}>
                <Text style={styles.adFreeText}>100% AD-FREE</Text>
              </View>
            </View>
            <Text style={styles.greeting}>{getGreeting()}</Text>
          </View>

          <TouchableOpacity
            style={styles.importButton}
            onPress={() => setShowImportModal(true)}
            activeOpacity={0.8}
          >
            <PlusCircle size={20} color="#1DB954" />
            <Text style={styles.importButtonText}>Import</Text>
          </TouchableOpacity>
        </View>

        {/* YouTube Music Style Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsContainer}
        >
          {FILTER_PILLS.map((pill) => {
            const isSelected = selectedPill === pill;
            return (
              <TouchableOpacity
                key={pill}
                style={[styles.pill, isSelected && styles.pillActive]}
                onPress={() => setSelectedPill(pill)}
                activeOpacity={0.8}
              >
                <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                  {pill}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Spotify "Good Afternoon" 2x3 Grid */}
        <View style={styles.gridContainer}>
          {/* Liked Songs Tile */}
          <TouchableOpacity
            style={styles.gridItem}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('Library')}
          >
            <View style={[styles.gridImage, styles.likedSongsBox]}>
              <Heart size={22} color="#FFFFFF" fill="#FFFFFF" />
            </View>
            <Text style={styles.gridText} numberOfLines={1}>
              Liked Songs ({likedTrackIds.length})
            </Text>
          </TouchableOpacity>

          {/* User Playlists */}
          {playlists.slice(0, 5).map((item) => (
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
                  <Music size={22} color="#B3B3B3" />
                </View>
              )}
              <Text style={styles.gridText} numberOfLines={2}>
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Horizontal Carousel: Trending & Quick Picks */}
        {topTracks.length > 0 && (
          <View style={styles.carouselSection}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Flame size={20} color="#FF5E3A" />
                <Text style={styles.sectionTitle}>Trending & Quick Picks</Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselContainer}
            >
              {topTracks.slice(0, 10).map((track, idx) => (
                <TouchableOpacity
                  key={track.youtubeId || (track as any).id || idx}
                  style={styles.carouselCard}
                  activeOpacity={0.85}
                  onPress={() => playTrack(track, topTracks)}
                >
                  <View style={styles.cardImageWrapper}>
                    <Image
                      source={{ uri: track.thumbnailUrl }}
                      style={styles.cardImage}
                    />
                    <View style={styles.quickPlayOverlay}>
                      <Play size={16} color="#000000" fill="#000000" style={{ marginLeft: 2 }} />
                    </View>
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text style={styles.cardArtist} numberOfLines={1}>
                    {track.artist || 'Doga Music'}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Featured / All Songs Section Header */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={20} color="#1DB954" />
            <Text style={styles.sectionTitle}>
              {selectedPill === 'All' ? 'All Songs' : `${selectedPill} Songs`}
            </Text>
          </View>
          <Text style={styles.songCountBadge}>{filteredTracks.length} tracks</Text>
        </View>
      </View>
    );
  }, [
    playlists,
    likedTrackIds.length,
    selectedPill,
    topTracks,
    filteredTracks.length,
    navigation,
    playTrack,
  ]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />

      {loadingInitial && topTracks.length === 0 ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <HomeSkeleton />
        </ScrollView>
      ) : (
        /* High Performance Virtualized List */
        <FlatList
          data={filteredTracks}
          renderItem={renderTrackItem}
          keyExtractor={keyExtractor}
          ListHeaderComponent={renderHeader}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          getItemLayout={getItemLayout}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#1DB954"
              colors={['#1DB954']}
            />
          }
        />
      )}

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
    backgroundColor: '#0a0a0a',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  adFreeBadge: {
    backgroundColor: 'rgba(29, 185, 84, 0.15)',
    borderColor: '#1DB954',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  adFreeText: {
    color: '#1DB954',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  greeting: {
    color: '#E0E0E0',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#181818',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  importButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  pillsContainer: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 8,
  },
  pill: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#1c1c1e',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  pillActive: {
    backgroundColor: '#1DB954',
    borderColor: '#1DB954',
  },
  pillText: {
    color: '#A0A0A0',
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: '#000000',
    fontWeight: '800',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
  },
  gridItem: {
    width: '48.5%',
    backgroundColor: '#181818',
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    height: 56,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.04)',
  },
  gridImage: {
    width: 56,
    height: 56,
  },
  likedSongsBox: {
    backgroundColor: '#4e148c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridFallback: {
    backgroundColor: '#282828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    paddingHorizontal: 10,
    letterSpacing: -0.2,
  },
  carouselSection: {
    marginTop: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 22,
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  songCountBadge: {
    color: '#777777',
    fontSize: 12,
    fontWeight: '600',
  },
  carouselContainer: {
    paddingHorizontal: 20,
    gap: 14,
  },
  carouselCard: {
    width: 136,
  },
  cardImageWrapper: {
    position: 'relative',
    width: 136,
    height: 136,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1e1e1e',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  quickPlayOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
    letterSpacing: -0.2,
  },
  cardArtist: {
    color: '#8E8E93',
    fontSize: 12,
    marginTop: 2,
    fontWeight: '400',
  },
});
