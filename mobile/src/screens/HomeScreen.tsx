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
  useWindowDimensions,
  Linking,
} from 'react-native';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { HomeSkeleton } from '../components/HomeSkeleton';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { DogaLogo } from '../components/DogaLogo';
import { PlusCircle, Sparkles, Music, Play, Radio, Flame, Heart, Pin, ArrowDownCircle, WifiOff, RefreshCw, Smartphone, Download } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const FILTER_PILLS = ['All', 'Music', 'Relax', 'Energize', 'Malayalam', 'Workout', 'Party'];
const APK_DOWNLOAD_URL = 'https://expo.dev/artifacts/eas/VHja3uZQbiafyAp9gd2KqfoII0WjTbK4NI3EVchfxQ0.apk';

export const HomeScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [topTracks, setTopTracks] = useState<TrackData[]>([]);
  const [selectedPill, setSelectedPill] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);
  const [downloadedCount, setDownloadedCount] = useState(() => DownloadService.getAllDownloadedTracks().length);
  const [isOffline, setIsOffline] = useState(false);
  const [pinnedPlaylistIds, setPinnedPlaylistIds] = useState<string[]>(() => DownloadService.getPinnedPlaylistIds());

  // Selective store subscriptions to avoid full re-renders on every progress tick
  const playTrack = usePlayerStore((s) => s.playTrack);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);

  useEffect(() => {
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    DownloadService.init().then(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });

    const unsubscribe = DownloadService.subscribe(() => {
      setPinnedPlaylistIds(DownloadService.getPinnedPlaylistIds());
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });
    return unsubscribe;
  }, []);

  // Pinned playlists get 1st priority in shortcuts
  const sortedPlaylists = useMemo(() => {
    return [...playlists].sort((a, b) => {
      const aPinned = DownloadService.isPinned(a._id) ? 1 : 0;
      const bPinned = DownloadService.isPinned(b._id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return 0;
    });
  }, [playlists, pinnedPlaylistIds]);

  const loadData = useCallback(async (isRefresh = false) => {
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    try {
      const [plist, tracks] = await Promise.all([
        MusicApi.getPlaylists(isRefresh),
        MusicApi.getTopTracks(isRefresh),
      ]);
      setPlaylists(plist);
      setTopTracks(tracks);
      setIsOffline(false);
    } catch (err) {
      console.warn('Load home error:', err);
      setIsOffline(true);
    } finally {
      setLoadingInitial(false);
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData(true);
    setRefreshing(false);
  }, [loadData]);

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Filter tracks based on selected pill, falling back to downloaded offline tracks when offline
  const filteredTracks = useMemo(() => {
    let sourceTracks = topTracks;
    if (sourceTracks.length === 0) {
      sourceTracks = DownloadService.getAllDownloadedTracks();
    }
    if (selectedPill === 'All' || selectedPill === 'Music') return sourceTracks;
    const term = selectedPill.toLowerCase();
    return sourceTracks.filter((t) => {
      const title = (t.title || '').toLowerCase();
      const artist = (t.artist || '').toLowerCase();
      return title.includes(term) || artist.includes(term);
    });
  }, [topTracks, selectedPill, downloadedCount]);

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

  const renderHeader = useMemo(() => {
    return (
      <View>
        {/* Offline Banner when no connection */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <View style={styles.offlineIconBox}>
              <WifiOff size={16} color="#FFB800" />
            </View>
            <Text style={styles.offlineBannerText}>
              Offline Mode • Showing {downloadedCount} downloaded songs
            </Text>
            <TouchableOpacity style={styles.offlineRetryBtn} onPress={onRefresh}>
              <RefreshCw size={12} color={colors.primary} />
              <Text style={styles.offlineRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Greeting Top Section */}
        <View style={styles.greetingContainer}>
          <Text style={styles.greeting}>{getGreeting()}</Text>
        </View>

        {/* Filter Pills */}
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
                delayPressIn={0}
                activeOpacity={0.8}
              >
                <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                  {pill}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 2 or 3-Column Shortcut Cards (PINNED PLAYLISTS GET FIRST PRIORITY) */}
        <View style={[styles.gridContainer, isDesktop && styles.desktopGridContainer]}>
          {/* Liked Songs Tile */}
          <TouchableOpacity
            style={[styles.gridItem, isDesktop && styles.desktopGridItem]}
            delayPressIn={0}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'liked-songs' })}
          >
            <View style={[styles.gridImage, styles.likedSongsBox]}>
              <Heart size={20} color="#FFFFFF" fill="#FFFFFF" />
            </View>
            <Text style={styles.gridText} numberOfLines={1}>
              Liked Songs ({likedTrackIds.length})
            </Text>
          </TouchableOpacity>

          {/* Downloaded Music Tile (Always accessible on Home) */}
          <TouchableOpacity
            style={[styles.gridItem, isDesktop && styles.desktopGridItem]}
            delayPressIn={0}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
          >
            <View style={[styles.gridImage, styles.downloadedSongsBox]}>
              <ArrowDownCircle size={22} color={colors.primary} strokeWidth={2.4} />
            </View>
            <Text style={styles.gridText} numberOfLines={1}>
              Downloads ({downloadedCount})
            </Text>
          </TouchableOpacity>

          {/* User & Recent Playlists (Sorted with Pinned Priority) */}
          {sortedPlaylists.slice(0, isDesktop ? 6 : 4).map((item) => {
            const isPinned = DownloadService.isPinned(item._id);
            return (
              <TouchableOpacity
                key={item._id}
                style={[styles.gridItem, isDesktop && styles.desktopGridItem]}
                delayPressIn={0}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('PlaylistDetail', { playlistId: item._id })}
              >
                {item.coverUrl ? (
                  <Image source={{ uri: item.coverUrl, cache: 'force-cache' as const }} style={styles.gridImage} />
                ) : (
                  <View style={[styles.gridImage, styles.gridFallback]}>
                    <Music size={20} color={colors.textSecondary} />
                  </View>
                )}
                <View style={styles.gridTextContainer}>
                  <Text style={styles.gridText} numberOfLines={2}>
                    {isPinned ? '📌 ' : ''}{item.title}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* APK Download Banner (Desktop only) */}
        {isDesktop && (
          <TouchableOpacity
            style={styles.apkDownloadBanner}
            onPress={() => Linking.openURL(APK_DOWNLOAD_URL)}
            activeOpacity={0.88}
          >
            <View style={styles.apkBannerLeft}>
              <View style={styles.apkBannerIcon}>
                <Smartphone size={22} color="#FFFFFF" />
              </View>
              <View style={styles.apkBannerText}>
                <Text style={styles.apkBannerTitle}>Get Doga on Android</Text>
                <Text style={styles.apkBannerSub}>Download the free APK — 100% offline playback, no ads</Text>
              </View>
            </View>
            <View style={styles.apkBannerBtn}>
              <Download size={15} color="#000000" />
              <Text style={styles.apkBannerBtnText}>Download APK</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Horizontal Carousel: Trending & Quick Picks */}
        {topTracks.length > 0 && (
          <View style={styles.carouselSection}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Flame size={19} color="#FF6B35" />
                <Text style={styles.sectionTitle}>Trending & Quick Picks</Text>
              </View>
              <Text style={styles.sectionSub}>Top Plays</Text>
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
                  delayPressIn={0}
                  activeOpacity={0.85}
                  onPress={() => playTrack(track, topTracks)}
                >
                  <View style={styles.cardImageWrapper}>
                    <Image
                      source={{ uri: track.thumbnailUrl, cache: 'force-cache' as const }}
                      style={styles.cardImage}
                    />
                    <View style={styles.quickPlayOverlay}>
                      <Play size={15} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 2 }} />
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

        {/* Featured / Filtered Songs Section Header */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>
              {isOffline
                ? 'Offline Music'
                : selectedPill === 'All'
                ? 'Discover & Play'
                : `${selectedPill} Songs`}
            </Text>
          </View>
          <Text style={styles.songCountBadge}>{filteredTracks.length} tracks</Text>
        </View>
      </View>
    );
  }, [
    sortedPlaylists,
    likedTrackIds.length,
    downloadedCount,
    isOffline,
    selectedPill,
    topTracks,
    filteredTracks.length,
    navigation,
    playTrack,
    onRefresh,
  ]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      {/* STATIC TOP HEADER BAR (Always accessible, zero status bar conflict) */}
      {!isDesktop && (
        <View style={styles.staticHeader}>
          <View style={styles.brandRow}>
            <View style={styles.brandIconWrapper}>
              <DogaLogo size={22} />
            </View>
            <Text style={styles.brandName}>Doga</Text>
            <View style={styles.adFreeBadge}>
              <Text style={styles.adFreeText}>100% AD-FREE</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.importButton}
            onPress={() => setShowImportModal(true)}
            delayPressIn={0}
            activeOpacity={0.8}
          >
            <PlusCircle size={18} color={colors.primary} />
            <Text style={styles.importButtonText}>Import</Text>
          </TouchableOpacity>
        </View>
      )}

      {loadingInitial && topTracks.length === 0 ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}>
          <HomeSkeleton />
        </ScrollView>
      ) : (
        <FlatList
          data={filteredTracks}
          renderItem={renderTrackItem}
          keyExtractor={keyExtractor}
          ListHeaderComponent={renderHeader}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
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
    backgroundColor: colors.bgPrimary,
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  staticHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 14,
    paddingBottom: 12,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    zIndex: 10,
  },
  greetingContainer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 4,
  },
  gridTextContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  brandIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    ...typography.brand,
  },
  adFreeBadge: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.borderActive,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  adFreeText: {
    color: colors.primary,
    ...typography.badge,
  },
  greeting: {
    ...typography.h1,
    fontSize: 24,
    marginTop: 2,
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgElevated,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  importButtonText: {
    color: colors.textPrimary,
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
    borderRadius: radii.full,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  pillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: colors.textDark,
    fontWeight: '800',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
  },
  desktopGridContainer: {
    paddingHorizontal: 24,
    gap: 12,
  },
  gridItem: {
    width: '48.5%',
    backgroundColor: colors.bgCard,
    borderRadius: radii.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    height: 56,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  desktopGridItem: {
    width: '31.8%',
    minWidth: 200,
    maxWidth: 380,
    height: 60,
  },
  desktopScrollContent: {
    paddingHorizontal: 28,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  gridImage: {
    width: 56,
    height: 56,
  },
  likedSongsBox: {
    backgroundColor: colors.likedPurple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadedSongsBox: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 184, 0, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 0, 0.25)',
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    gap: 8,
  },
  offlineIconBox: {
    width: 24,
    height: 24,
    borderRadius: radii.xs,
    backgroundColor: 'rgba(255, 184, 0, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBannerText: {
    color: '#FFB800',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  offlineRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
  },
  offlineRetryText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  gridFallback: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    paddingHorizontal: 10,
    letterSpacing: -0.2,
  },
  carouselSection: {
    marginTop: 20,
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
    ...typography.h2,
  },
  sectionSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  songCountBadge: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  carouselContainer: {
    paddingHorizontal: 20,
    gap: 14,
  },
  carouselCard: {
    width: 140,
  },
  cardImageWrapper: {
    position: 'relative',
    width: 140,
    height: 140,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  quickPlayOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 4,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 8,
    letterSpacing: -0.2,
  },
  cardArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '400',
  },
  apkDownloadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(29, 185, 84, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginTop: 20,
    marginHorizontal: 0,
  },
  apkBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  apkBannerIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  apkBannerText: {
    flex: 1,
  },
  apkBannerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 3,
  },
  apkBannerSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  apkBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    marginLeft: 16,
  },
  apkBannerBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
});
