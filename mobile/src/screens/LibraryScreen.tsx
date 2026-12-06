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
  Platform,
  useWindowDimensions,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { UploadTrackModal } from '../components/UploadTrackModal';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { upscaleArtworkUrl } from '../utils/artwork';
import { Plus, Heart, Music, ArrowDownCircle, Pin, FolderHeart, Sparkles, WifiOff, RefreshCw, UploadCloud } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

export const LibraryScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [playlists, setPlaylists] = useState<PlaylistData[]>(() => MusicApi.getCachedPlaylistsSync());
  const [refreshing, setRefreshing] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [downloadedCount, setDownloadedCount] = useState(() => DownloadService.getAllDownloadedTracks().length);
  const [isOffline, setIsOffline] = useState(false);
  const [, setPinRevision] = useState(0);

  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);

  const loadPlaylists = useCallback(async (isRefresh = false) => {
    // Keep local offline count accurate before and after network calls
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    try {
      const [data, uploaded] = await Promise.all([
        MusicApi.getPlaylists(isRefresh),
        MusicApi.getUploadedTracks().catch(() => []),
      ]);
      setPlaylists(data);
      if (Array.isArray(uploaded)) setUploadedCount(uploaded.length);
      setIsOffline(false);
    } catch (err) {
      console.warn('Library load error:', err);
      setIsOffline(true);
    } finally {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    }
  }, []);

  useEffect(() => {
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    DownloadService.init().then(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });

    loadPlaylists(false);

    const unsubscribe = DownloadService.subscribe(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
      setPinRevision((r) => r + 1);
    });
    const unsubPlaylists = MusicApi.subscribePlaylistsChanged(() => {
      loadPlaylists(true);
    });
    const unsubUploads = MusicApi.subscribeUploadedTracksChanged(() => {
      MusicApi.getUploadedTracks()
        .then((list) => setUploadedCount(list.length))
        .catch(() => {});
    });

    return () => {
      unsubscribe();
      unsubPlaylists();
      unsubUploads();
    };
  }, [loadPlaylists]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPlaylists(true);
    setRefreshing(false);
  };

  const handleTogglePin = async (id: string) => {
    await DownloadService.togglePin(id);
    setPinRevision((r) => r + 1);
  };

  const isDownloadedPinned = DownloadService.isPinned('downloaded-tracks');

  // Sort playlists: Pinned items to the top
  const sortedPlaylists = [...playlists].sort((a, b) => {
    const aPinned = DownloadService.isPinned(a._id);
    const bPinned = DownloadService.isPinned(b._id);
    if (aPinned && !bPinned) return -1;
    if (!aPinned && bPinned) return 1;
    return 0;
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      {/* Header */}
      {!isDesktop && (
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>D</Text>
            </View>
            <Text style={styles.title}>Your Library</Text>
          </View>

          <View style={styles.mobileHeaderActions}>
            <TouchableOpacity
              style={styles.addButton}
              onPress={() => setShowUploadModal(true)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <UploadCloud size={20} color="#38BDF8" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.addButton}
              onPress={() => setShowImportModal(true)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Plus size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      <ScrollView
        style={styles.list}
        contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}
        showsVerticalScrollIndicator={Platform.OS === 'web'}
        refreshControl={
          Platform.OS === 'web' ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          )
        }
      >
        {/* Offline Notice Banner */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <View style={styles.offlineIconBox}>
              <WifiOff size={18} color="#FFB800" />
            </View>
            <View style={styles.offlineTextContainer}>
              <Text style={styles.offlineTitle}>Offline Mode Active</Text>
              <Text style={styles.offlineSubtitle}>
                No internet connection. Showing your device's downloaded ({downloadedCount}) and liked songs.
              </Text>
            </View>
            <TouchableOpacity style={styles.offlineRetryBtn} onPress={onRefresh}>
              <RefreshCw size={13} color={colors.primary} />
              <Text style={styles.offlineRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {isDesktop ? (
          <View style={styles.desktopContainer}>
            {/* Desktop Page Title */}
            <View style={styles.desktopTopRow}>
              <Text style={styles.desktopPageTitle}>Your Library</Text>
              <View style={styles.desktopCtaRow}>
                <TouchableOpacity
                  style={styles.desktopUploadCta}
                  onPress={() => setShowUploadModal(true)}
                  activeOpacity={0.8}
                >
                  <UploadCloud size={16} color="#38BDF8" />
                  <Text style={styles.desktopUploadCtaText}>Upload Song</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.desktopImportCta}
                  onPress={() => setShowImportModal(true)}
                  activeOpacity={0.8}
                >
                  <Plus size={16} color="#000000" />
                  <Text style={styles.desktopImportCtaText}>Import Playlist</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Desktop Collection Cards */}
            <View style={styles.desktopCollectionGrid}>
              {/* Liked Songs Card */}
              <TouchableOpacity
                style={[styles.desktopCollectionCard, styles.desktopLikedCard]}
                activeOpacity={0.85}
                onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'liked-songs' })}
              >
                <View style={styles.desktopCollectionCardContent}>
                  <View style={styles.desktopLikedIcon}>
                    <Heart size={26} color="#FFFFFF" fill="#FFFFFF" />
                  </View>
                  <View>
                    <Text style={styles.desktopCollectionTitle}>Liked Songs</Text>
                    <Text style={styles.desktopCollectionSub}>{likedTrackIds.length} tracks</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Downloaded Music Card */}
              <TouchableOpacity
                style={[styles.desktopCollectionCard, styles.desktopDownloadCard]}
                activeOpacity={0.85}
                onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
              >
                <View style={styles.desktopCollectionCardContent}>
                  <View style={styles.desktopDownloadIcon}>
                    <ArrowDownCircle size={26} color={colors.primary} strokeWidth={2.4} />
                  </View>
                  <View>
                    <Text style={styles.desktopCollectionTitle}>Downloaded Music</Text>
                    <Text style={styles.desktopCollectionSub}>{downloadedCount} songs offline</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* My Uploads Card */}
              <TouchableOpacity
                style={[styles.desktopCollectionCard, styles.desktopUploadCard]}
                activeOpacity={0.85}
                onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'uploaded-tracks' })}
              >
                <View style={styles.desktopCollectionCardContent}>
                  <View style={styles.desktopUploadIcon}>
                    <UploadCloud size={26} color="#38BDF8" strokeWidth={2.2} />
                  </View>
                  <View>
                    <Text style={styles.desktopCollectionTitle}>My Uploads</Text>
                    <Text style={styles.desktopCollectionSub}>{uploadedCount} tracks stored in DB</Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>

            {/* Desktop Playlists Header */}
            <View style={[styles.sectionHeader, { marginTop: 32, marginBottom: 16 }]}>
              <Text style={styles.desktopSectionHeading}>Your Playlists</Text>
              <Text style={styles.playlistCountBadge}>{sortedPlaylists.length} playlists</Text>
            </View>

            {/* Desktop Playlists Grid */}
            {sortedPlaylists.length === 0 ? (
              <View style={styles.desktopEmptyBox}>
                <FolderHeart size={44} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No Playlists Yet</Text>
                <Text style={styles.emptySubtitle}>
                  Import Spotify or YouTube links to start building your personal ad-free library.
                </Text>
              </View>
            ) : (
              <View style={styles.desktopPlaylistGrid}>
                {sortedPlaylists.map((pl) => {
                  const isPinned = DownloadService.isPinned(pl._id);
                  return (
                    <TouchableOpacity
                      key={pl._id}
                      style={styles.desktopPlaylistCard}
                      activeOpacity={0.85}
                      onPress={() => navigation.navigate('PlaylistDetail', { playlistId: pl._id })}
                    >
                      <View style={styles.desktopArtworkWrapper}>
                        {pl.coverUrl ? (
                          <Image
                            source={{ uri: upscaleArtworkUrl(pl.coverUrl, 360) || pl.coverUrl }}
                            style={styles.desktopPlaylistCover}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={[styles.desktopPlaylistCover, styles.fallbackImage]}>
                            <Music size={32} color={colors.textSecondary} />
                          </View>
                        )}
                        {isPinned && (
                          <View style={styles.desktopPinBadge}>
                            <Pin size={11} color="#000000" fill="#000000" />
                          </View>
                        )}
                      </View>
                      <Text style={styles.desktopCardTitle} numberOfLines={1}>
                        {pl.title}
                      </Text>
                      <Text style={styles.desktopCardSub} numberOfLines={1}>
                        {pl.trackCount || pl.tracks?.length || 0} tracks • Playlist
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        ) : (
          <>
            {/* SECTION 1: YOUR COLLECTION */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your Collection</Text>
            </View>

            {/* Offline Downloaded Music Special Row */}
            <TouchableOpacity
              style={styles.playlistRow}
              activeOpacity={0.78}
              delayPressIn={0}
              onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
            >
              <View style={styles.downloadedIconBox}>
                <ArrowDownCircle size={24} color={colors.primary} strokeWidth={2.4} />
              </View>
              <View style={styles.playlistInfo}>
                <Text style={styles.playlistTitle}>Downloaded Music</Text>
                <Text style={styles.playlistMeta}>
                  Offline Storage • {downloadedCount} songs
                </Text>
              </View>
              {isDownloadedPinned && (
                <View style={styles.pinButton}>
                  <Pin size={16} color={colors.primary} fill={colors.primary} />
                </View>
              )}
            </TouchableOpacity>

            {/* Liked Songs Special Row */}
            <TouchableOpacity
              style={styles.playlistRow}
              activeOpacity={0.78}
              delayPressIn={0}
              onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'liked-songs' })}
            >
              <View style={styles.likedIconBox}>
                <Heart size={22} color="#FFFFFF" fill="#FFFFFF" />
              </View>
              <View style={styles.playlistInfo}>
                <Text style={styles.playlistTitle}>Liked Songs</Text>
                <Text style={styles.playlistMeta}>
                  Auto-Playlist • {likedTrackIds.length} tracks
                </Text>
              </View>
            </TouchableOpacity>

            {/* Uploaded Songs Special Row */}
            <TouchableOpacity
              style={styles.playlistRow}
              activeOpacity={0.78}
              delayPressIn={0}
              onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'uploaded-tracks' })}
            >
              <View style={styles.uploadedIconBox}>
                <UploadCloud size={22} color="#38BDF8" strokeWidth={2.2} />
              </View>
              <View style={styles.playlistInfo}>
                <Text style={styles.playlistTitle}>My Uploads</Text>
                <Text style={styles.playlistMeta}>
                  Database Storage • {uploadedCount} uploaded songs
                </Text>
              </View>
            </TouchableOpacity>

            {/* SECTION 2: YOUR PLAYLISTS */}
            <View style={[styles.sectionHeader, { marginTop: 20 }]}>
              <Text style={styles.sectionTitle}>Your Playlists</Text>
              <Text style={styles.playlistCountBadge}>{sortedPlaylists.length} playlists</Text>
            </View>

            {sortedPlaylists.length === 0 ? (
              isOffline ? (
                <View style={styles.emptyContainer}>
                  <WifiOff size={36} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>You're Currently Offline</Text>
                  <Text style={styles.emptySubtitle}>
                    Cloud playlists will sync automatically once an internet connection is restored.
                  </Text>
                  <TouchableOpacity
                    style={styles.importCtaButton}
                    onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
                    delayPressIn={0}
                    activeOpacity={0.85}
                  >
                    <ArrowDownCircle size={16} color={colors.textDark} />
                    <Text style={styles.importCtaText}>Open Downloads ({downloadedCount} songs)</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.emptyContainer}>
                  <FolderHeart size={36} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>No Playlists Yet</Text>
                  <Text style={styles.emptySubtitle}>
                    Paste any Spotify or YouTube link to import albums, playlists, or songs ad-free into Doga.
                  </Text>
                  <TouchableOpacity
                    style={styles.importCtaButton}
                    onPress={() => setShowImportModal(true)}
                    delayPressIn={0}
                    activeOpacity={0.85}
                  >
                    <Sparkles size={16} color={colors.textDark} />
                    <Text style={styles.importCtaText}>Import Playlist</Text>
                  </TouchableOpacity>
                </View>
              )
            ) : (
              sortedPlaylists.map((pl) => {
                const isPinned = DownloadService.isPinned(pl._id);
                return (
                  <TouchableOpacity
                    key={pl._id}
                    style={[styles.playlistRow, isPinned && styles.pinnedRow]}
                    activeOpacity={0.78}
                    delayPressIn={0}
                    onPress={() => navigation.navigate('PlaylistDetail', { playlistId: pl._id })}
                  >
                    {pl.coverUrl ? (
                      <Image source={{ uri: pl.coverUrl, cache: 'force-cache' as const }} style={styles.playlistImage} />
                    ) : (
                      <View style={[styles.playlistImage, styles.fallbackImage]}>
                        <Music size={22} color={colors.textSecondary} />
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

                    {isPinned && (
                      <View style={styles.pinButton}>
                        <Pin size={16} color={colors.primary} fill={colors.primary} />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <ImportPlaylistModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={(newPlaylist) => {
          loadPlaylists();
          navigation.navigate('PlaylistDetail', { playlistId: newPlaylist._id });
        }}
      />

      <UploadTrackModal
        visible={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSuccess={(_, targetPlaylistId) => {
          loadPlaylists(true);
          navigation.navigate('PlaylistDetail', { playlistId: targetPlaylistId || 'uploaded-tracks' });
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.bgPrimary,
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 16,
    paddingBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.textDark,
    fontWeight: '900',
    fontSize: 15,
  },
  title: {
    ...typography.h1,
    fontSize: 24,
  },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
    paddingHorizontal: 16,
  },
  desktopScrollContent: {
    paddingHorizontal: 32,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 60,
  },
  desktopContainer: {
    paddingTop: 24,
  },
  desktopTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  desktopPageTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  desktopCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mobileHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  desktopUploadCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0F222D',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  desktopUploadCtaText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  desktopImportCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  desktopImportCtaText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '700',
  },
  desktopCollectionGrid: {
    flexDirection: 'row',
    gap: 16,
  },
  desktopCollectionCard: {
    flex: 1,
    maxWidth: 320,
    borderRadius: 8,
    padding: 16,
    height: 90,
    justifyContent: 'center',
  },
  desktopLikedCard: {
    backgroundColor: '#3E24A0',
  },
  desktopDownloadCard: {
    backgroundColor: '#0D3820',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
  },
  desktopUploadCard: {
    backgroundColor: '#0E2433',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
  },
  desktopCollectionCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  desktopLikedIcon: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: '#5A3CE0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopDownloadIcon: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: 'rgba(29, 185, 84, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopUploadIcon: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopCollectionTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  desktopCollectionSub: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 12,
    marginTop: 2,
  },
  desktopSectionHeading: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  desktopPlaylistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
  },
  desktopPlaylistCard: {
    width: 180,
    backgroundColor: '#121714',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1C2520',
  },
  desktopArtworkWrapper: {
    position: 'relative',
    marginBottom: 10,
  },
  desktopPlaylistCover: {
    width: 156,
    height: 156,
    borderRadius: 6,
    backgroundColor: '#1C2520',
  },
  desktopPinBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: colors.primary,
    padding: 4,
    borderRadius: 4,
  },
  desktopCardTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  desktopCardSub: {
    color: colors.textMuted,
    fontSize: 12,
  },
  desktopEmptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    backgroundColor: '#101512',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1C2520',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    marginTop: 10,
    marginBottom: 8,
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  playlistCountBadge: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: radii.md,
    marginVertical: 2,
  },
  pinnedRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  downloadedIconBox: {
    width: 54,
    height: 54,
    borderRadius: radii.sm + 2,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderActive,
  },
  likedIconBox: {
    width: 54,
    height: 54,
    borderRadius: radii.sm + 2,
    backgroundColor: colors.likedPurple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadedIconBox: {
    width: 54,
    height: 54,
    borderRadius: radii.sm + 2,
    backgroundColor: '#0E2433',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  playlistImage: {
    width: 54,
    height: 54,
    borderRadius: radii.sm + 2,
    backgroundColor: colors.bgElevated,
  },
  fallbackImage: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playlistTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  playlistMeta: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '400',
  },
  pinButton: {
    padding: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 50,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 14,
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  importCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: radii.full,
    marginTop: 20,
  },
  importCtaText: {
    color: colors.textDark,
    fontSize: 14,
    fontWeight: '800',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 184, 0, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 0, 0.25)',
    borderRadius: radii.md,
    padding: 12,
    marginBottom: 16,
  },
  offlineIconBox: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255, 184, 0, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  offlineTextContainer: {
    flex: 1,
    marginRight: 8,
  },
  offlineTitle: {
    color: '#FFB800',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  offlineSubtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  offlineRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
  },
  offlineRetryText: {
    color: colors.primary,
    fontSize: 11.5,
    fontWeight: '700',
  },
});
