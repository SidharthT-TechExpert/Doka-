import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  Platform,
  Alert,
  Share,
  PanResponder,
  Animated,
  Vibration,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import {
  ChevronLeft,
  Play,
  Shuffle,
  MoreVertical,
  Music2,
  Pin,
  ArrowDownToLine,
  CheckCircle2,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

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
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);

  const playlistRef = useRef(playlist);
  playlistRef.current = playlist;

  const dragStartIndexRef = useRef<number | null>(null);
  const currentHoverIndexRef = useRef<number | null>(null);
  const dragTranslateY = useRef(new Animated.Value(0)).current;

  const playTrack = usePlayerStore((s) => s.playTrack);
  const isShuffled = usePlayerStore((s) => s.isShuffled);
  const shufflePlay = usePlayerStore((s) => s.shufflePlay);

  const getDragHandlers = useCallback((index: number) => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        try {
          Vibration.vibrate(35);
        } catch {}
        setScrollEnabled(false);
        dragStartIndexRef.current = index;
        currentHoverIndexRef.current = index;
        dragTranslateY.setValue(0);
        setDraggingIndex(index);
      },
      onPanResponderMove: (_, gesture) => {
        const fromIdx = dragStartIndexRef.current;
        if (fromIdx === null) return;
        dragTranslateY.setValue(gesture.dy);

        const ITEM_HEIGHT = 64;
        const total = playlistRef.current?.tracks?.length || 0;
        const slotDelta = Math.round(gesture.dy / ITEM_HEIGHT);
        currentHoverIndexRef.current = Math.max(0, Math.min(total - 1, fromIdx + slotDelta));
      },
      onPanResponderRelease: async () => {
        const fromIdx = dragStartIndexRef.current;
        const toIdx = currentHoverIndexRef.current;
        dragStartIndexRef.current = null;
        setDraggingIndex(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);

        if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
          const currentTracks = playlistRef.current?.tracks || [];
          if (fromIdx < currentTracks.length && toIdx < currentTracks.length) {
            const updated = [...currentTracks];
            const [moved] = updated.splice(fromIdx, 1);
            updated.splice(toIdx, 0, moved);
            setPlaylist((prev) => (prev ? { ...prev, tracks: updated } : null));

            // Auto-save immediately to database
            if (playlistId !== 'downloaded-tracks') {
              try {
                const trackIds = updated
                  .map((t) => t.youtubeId || (t as any).id || (t as any)._id)
                  .filter(Boolean);
                const targetId = playlistRef.current?._id || playlistId;
                await MusicApi.reorderPlaylistTracks(targetId, trackIds);
              } catch (err) {
                console.warn('[PlaylistDetail] Auto-save reorder failed:', err);
              }
            }
          }
        }
      },
      onPanResponderTerminate: () => {
        dragStartIndexRef.current = null;
        setDraggingIndex(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);
      },
    }).panHandlers;
  }, [playlistId, dragTranslateY]);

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

      // Handle virtual Liked Songs playlist
      if (playlistId === 'liked-songs') {
        const likedTracks = usePlayerStore.getState().likedTracks || [];
        setPlaylist({
          _id: 'liked-songs',
          title: 'Liked Songs',
          description: `${likedTracks.length} favorite tracks • 100% Offline Ready`,
          coverUrl: likedTracks[0]?.thumbnailUrl || '',
          isFavorite: true,
          trackCount: likedTracks.length,
          tracks: likedTracks,
        });
        setIsPinned(DownloadService.isPinned('liked-songs'));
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

    const unsubscribeDownload = DownloadService.subscribe(() => {
      setIsPinned(DownloadService.isPinned(playlistId));
      if (playlistId === 'downloaded-tracks') {
        const offlineTracks = DownloadService.getAllDownloadedTracks();
        setPlaylist((prev) => (prev ? { ...prev, tracks: offlineTracks, trackCount: offlineTracks.length } : null));
      }
    });

    const unsubscribePlayer = usePlayerStore.subscribe((state, prevState) => {
      if (playlistId === 'liked-songs' && state.likedTracks !== prevState.likedTracks) {
        setPlaylist((prev) =>
          prev
            ? {
                ...prev,
                tracks: state.likedTracks,
                trackCount: state.likedTracks.length,
                coverUrl: state.likedTracks[0]?.thumbnailUrl || '',
                description: `${state.likedTracks.length} favorite tracks • 100% Offline Ready`,
              }
            : null,
        );
      }
    });

    return () => {
      unsubscribeDownload();
      unsubscribePlayer();
    };
  }, [loadPlaylist, playlistId]);

  const handlePlayAll = () => {
    if (playlist && playlist.tracks && playlist.tracks.length > 0) {
      playTrack(playlist.tracks[0], playlist.tracks);
    }
  };

  const handleShufflePlay = () => {
    if (playlist && playlist.tracks && playlist.tracks.length > 0) {
      try {
        Vibration.vibrate(30);
      } catch {}
      shufflePlay(playlist.tracks);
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

  const handlePlaylistMore = async () => {
    if (!playlist) return;

    // 1. Downloaded Music Page Header 3-Dots Logic
    if (playlistId === 'downloaded-tracks') {
      const storageSize = await DownloadService.getStorageSizeFormatted();
      const trackCount = playlist.tracks?.length || 0;
      Alert.alert(
        'Downloaded Music',
        `Offline Storage: ${storageSize} • ${trackCount} songs offline`,
        [
          {
            text: 'Add All to Queue',
            onPress: () => {
              if (playlist.tracks && playlist.tracks.length > 0) {
                playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
                Alert.alert('Queue Updated', `Added ${playlist.tracks.length} offline songs to queue.`);
              }
            },
          },
          {
            text: 'Delete All Downloads',
            style: 'destructive',
            onPress: () => {
              Alert.alert(
                'Delete All Downloads',
                `Are you sure you want to delete all ${trackCount} offline songs? This will free up ${storageSize} on your device.`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete All',
                    style: 'destructive',
                    onPress: async () => {
                      await DownloadService.removeAllDownloads();
                      await loadPlaylist();
                    },
                  },
                ],
              );
            },
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }

    // 2. Liked Songs Page Header 3-Dots Logic
    if (playlistId === 'liked-songs') {
      const trackCount = playlist.tracks?.length || 0;
      Alert.alert(
        'Liked Songs',
        `${trackCount} favorite tracks • Auto-Playlist`,
        [
          {
            text: allDownloaded ? 'All Songs Downloaded' : 'Download All Liked Songs',
            onPress: () => {
              if (!allDownloaded) {
                handleDownloadPlaylist();
              }
            },
          },
          {
            text: 'Add All to Queue',
            onPress: () => {
              if (playlist.tracks && playlist.tracks.length > 0) {
                playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
                Alert.alert('Queue Updated', `Added ${playlist.tracks.length} liked songs to queue.`);
              }
            },
          },
          {
            text: 'Clear All Liked Songs',
            style: 'destructive',
            onPress: () => {
              Alert.alert(
                'Clear Liked Songs',
                'Are you sure you want to remove all songs from your Liked Songs? (Offline downloaded files will not be deleted)',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear All',
                    style: 'destructive',
                    onPress: async () => {
                      usePlayerStore.getState().clearLikedTracks();
                      await loadPlaylist();
                    },
                  },
                ],
              );
            },
          },
          {
            text: 'Share',
            onPress: async () => {
              try {
                await Share.share({
                  message: `Check out my ${trackCount} favorite songs on Doga Music!`,
                });
              } catch {}
            },
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }

    // 3. Normal / Custom Playlists Header 3-Dots Logic
    Alert.alert(
      playlist.title,
      `${playlist.tracks?.length || 0} songs`,
      [
        {
          text: 'Add All to Queue',
          onPress: () => {
            if (playlist.tracks && playlist.tracks.length > 0) {
              playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
              Alert.alert('Queue Updated', `Added ${playlist.tracks.length} songs to queue.`);
            }
          },
        },
        {
          text: 'Share Playlist',
          onPress: async () => {
            try {
              await Share.share({
                message: `Check out "${playlist.title}" on Doga Music!`,
              });
            } catch {}
          },
        },
        {
          text: 'Delete Playlist',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Delete Playlist',
              `Are you sure you want to delete "${playlist.title}"?`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await MusicApi.deletePlaylist(playlistId);
                      navigation.goBack();
                    } catch (e: any) {
                      Alert.alert('Error', e.message || 'Could not delete playlist');
                    }
                  },
                },
              ],
            );
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const tracks = playlist?.tracks || [];
  const allDownloaded = tracks.length > 0 && tracks.every((t) => DownloadService.isDownloaded(t.youtubeId || (t as any).id));

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={colors.primary} />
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
        colors={colors.heroGradient}
        style={styles.heroGradient}
      >
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <ChevronLeft size={26} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Proportioned Artwork & Playlist Title Header */}
        <View style={styles.header}>
          {playlist?.coverUrl ? (
            <Image source={{ uri: playlist.coverUrl }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.coverFallback]}>
              <Music2 size={40} color={colors.textSecondary} />
            </View>
          )}

          <Text style={styles.title} numberOfLines={2}>
            {playlist?.title}
          </Text>

          {playlist?.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {playlist.description}
            </Text>
          ) : null}

          <View style={styles.metaBadgeRow}>
            <Text style={styles.meta}>
              Doga Pure • {tracks.length} songs • 100% Ad-Free
            </Text>
          </View>
        </View>
      </LinearGradient>

      {/* Action Controls Bar */}
      <View style={styles.actionsBar}>
        <View style={styles.leftActions}>
          {/* Pin Button */}
          <TouchableOpacity
            style={[styles.actionIcon, isPinned && styles.actionIconPinned]}
            onPress={handleTogglePin}
            delayPressIn={0}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Pin size={20} color={isPinned ? colors.primary : colors.textSecondary} fill={isPinned ? colors.primary : 'transparent'} />
          </TouchableOpacity>

          {/* Download Playlist Button */}
          {playlistId !== 'downloaded-tracks' && (
            <TouchableOpacity
              style={styles.actionIcon}
              onPress={handleDownloadPlaylist}
              delayPressIn={0}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              {isDownloading ? (
                <View style={styles.downloadBadge}>
                  <ActivityIndicator size="small" color={colors.primary} style={{ transform: [{ scale: 0.75 }] }} />
                  <Text style={styles.downloadBadgeText}>{downloadProgress}</Text>
                </View>
              ) : allDownloaded ? (
                <CheckCircle2 size={22} color={colors.primary} />
              ) : (
                <ArrowDownToLine size={22} color={colors.textSecondary} />
              )}
            </TouchableOpacity>
          )}

          {/* Shuffle Button with Active Indicator */}
          <TouchableOpacity
            style={[styles.actionIcon, isShuffled && styles.actionIconActive]}
            onPress={handleShufflePlay}
            delayPressIn={0}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Shuffle size={20} color={isShuffled ? colors.primary : colors.textSecondary} />
            {isShuffled && <View style={styles.activeDot} />}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionIcon}
            onPress={handlePlaylistMore}
            delayPressIn={0}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <MoreVertical size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Prominent Play Floating Button */}
        <View style={styles.rightActions}>
          <TouchableOpacity
            style={styles.playButton}
            onPress={handlePlayAll}
            delayPressIn={0}
            activeOpacity={0.88}
          >
            <Play size={24} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 2 }} />
          </TouchableOpacity>
        </View>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      <FlatList
        scrollEnabled={scrollEnabled}
        data={tracks}
        keyExtractor={(track, idx) => track.youtubeId || (track as any).id || String(idx)}
        renderItem={({ item, index }) => {
          const isItemDragging = draggingIndex === index;
          return (
            <TrackItem
              track={item}
              index={index}
              queue={tracks}
              playlistId={playlistId}
              onTrackRemoved={loadPlaylist}
              isReordering={playlistId !== 'downloaded-tracks'}
              isDragging={isItemDragging}
              dragHandlers={getDragHandlers(index)}
              style={isItemDragging ? { transform: [{ translateY: dragTranslateY }] } : undefined}
            />
          );
        }}
        ListHeaderComponent={renderHeader}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android' && draggingIndex === null}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  heroGradient: {
    paddingBottom: 14,
  },
  navBar: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 12,
    paddingBottom: 8,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 2,
  },
  cover: {
    width: 170,
    height: 170,
    borderRadius: radii.md + 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
    elevation: 10,
    backgroundColor: colors.bgElevated,
  },
  coverFallback: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginTop: 14,
  },
  description: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 5,
    paddingHorizontal: 12,
    lineHeight: 18,
  },
  metaBadgeRow: {
    marginTop: 6,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  actionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    marginBottom: 6,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIcon: {
    padding: 8,
    borderRadius: radii.sm,
  },
  actionIconPinned: {
    backgroundColor: colors.primaryMuted,
  },
  actionIconActive: {
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
  },
  downloadBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryGlow,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  downloadBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  rightActions: {},
  playButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  errorText: {
    color: colors.textSecondary,
    fontSize: 16,
  },
});
