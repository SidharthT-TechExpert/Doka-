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
  ArrowUpDown,
  Check,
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
  const [isReordering, setIsReordering] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);

  const playlistRef = useRef(playlist);
  playlistRef.current = playlist;

  const dragStartIndexRef = useRef<number | null>(null);
  const currentHoverIndexRef = useRef<number | null>(null);
  const initialTracksRef = useRef<TrackData[]>([]);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  const getDragHandlers = useCallback((index: number) => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        setScrollEnabled(false);
        dragStartIndexRef.current = index;
        currentHoverIndexRef.current = index;
        initialTracksRef.current = [...(playlistRef.current?.tracks || [])];
        setDraggingIndex(index);
      },
      onPanResponderMove: (_, gesture) => {
        const fromIdx = dragStartIndexRef.current;
        if (fromIdx === null || initialTracksRef.current.length === 0) return;

        const ITEM_HEIGHT = 64;
        const slotDelta = Math.round(gesture.dy / ITEM_HEIGHT);
        const targetIdx = Math.max(
          0,
          Math.min(initialTracksRef.current.length - 1, fromIdx + slotDelta)
        );

        if (targetIdx !== currentHoverIndexRef.current) {
          currentHoverIndexRef.current = targetIdx;
          const updated = [...initialTracksRef.current];
          const [moved] = updated.splice(fromIdx, 1);
          updated.splice(targetIdx, 0, moved);
          setPlaylist((prev) => (prev ? { ...prev, tracks: updated } : null));
        }
      },
      onPanResponderRelease: async () => {
        const fromIdx = dragStartIndexRef.current;
        const toIdx = currentHoverIndexRef.current;
        dragStartIndexRef.current = null;
        setDraggingIndex(null);
        setScrollEnabled(true);

        if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
          const currentTracks = playlistRef.current?.tracks || [];
          if (playlistId !== 'downloaded-tracks') {
            try {
              const trackIds = currentTracks
                .map((t) => t.youtubeId || (t as any).id || (t as any)._id)
                .filter(Boolean);
              await MusicApi.reorderPlaylistTracks(playlistId, trackIds);
            } catch (err) {
              console.warn('[PlaylistDetail] Reorder failed:', err);
            }
          }
        }
      },
      onPanResponderTerminate: () => {
        dragStartIndexRef.current = null;
        setDraggingIndex(null);
        setScrollEnabled(true);
      },
    }).panHandlers;
  }, [playlistId]);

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

  const handlePlaylistMore = () => {
    if (!playlist || playlistId === 'downloaded-tracks') return;
    Alert.alert(
      playlist.title,
      'Playlist options',
      [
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

          {/* Shuffle Button */}
          <TouchableOpacity
            style={styles.actionIcon}
            onPress={handleShufflePlay}
            delayPressIn={0}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Shuffle size={20} color={colors.primary} />
          </TouchableOpacity>

          {/* Reorder / Arrange Button */}
          {playlistId !== 'downloaded-tracks' && tracks.length > 1 && (
            <TouchableOpacity
              style={[styles.actionIcon, isReordering && styles.actionIconActive]}
              onPress={() => setIsReordering((prev) => !prev)}
              delayPressIn={0}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <ArrowUpDown size={20} color={isReordering ? colors.primary : colors.textSecondary} />
            </TouchableOpacity>
          )}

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

      {/* Rearrange / Order Helper Banner */}
      {isReordering && (
        <View style={styles.reorderBanner}>
          <View style={styles.bannerHandleRow}>
            <View style={styles.bannerDragHandle}>
              <View style={styles.bannerDragBar} />
              <View style={styles.bannerDragBar} />
            </View>
            <Text style={styles.reorderBannerText}>Arranging • Drag ＝ to move songs</Text>
          </View>
          <TouchableOpacity
            style={styles.reorderDoneBtn}
            onPress={() => setIsReordering(false)}
          >
            <Check size={14} color={colors.textDark} />
            <Text style={styles.reorderDoneText}>Done</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      <FlatList
        scrollEnabled={scrollEnabled}
        data={tracks}
        keyExtractor={(track, idx) => track.youtubeId || (track as any).id || String(idx)}
        renderItem={({ item, index }) => (
          <TrackItem
            track={item}
            index={index}
            queue={tracks}
            playlistId={playlistId}
            onTrackRemoved={loadPlaylist}
            isReordering={isReordering}
            isDragging={draggingIndex === index}
            dragHandlers={getDragHandlers(index)}
          />
        )}
        ListHeaderComponent={renderHeader}
        initialNumToRender={14}
        maxToRenderPerBatch={10}
        windowSize={5}
        getItemLayout={(data, index) => ({ length: 64, offset: 64 * index, index })}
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
    backgroundColor: colors.primaryMuted,
  },
  reorderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.25)',
  },
  reorderBannerText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  bannerHandleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerDragHandle: {
    width: 14,
    height: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerDragBar: {
    width: 13,
    height: 2,
    backgroundColor: colors.primary,
    borderRadius: 1,
    marginVertical: 1.2,
  },
  reorderDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  reorderDoneText: {
    color: colors.textDark,
    fontSize: 12,
    fontWeight: '700',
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
