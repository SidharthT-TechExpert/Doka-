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
  Share,
  PanResponder,
  Animated,
  Vibration,
  Dimensions,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { PlaylistActionModal, PlaylistActionOption } from '../components/PlaylistActionModal';
import { DarkConfirmModal } from '../components/DarkConfirmModal';
import { UploadTrackModal } from '../components/UploadTrackModal';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { upscaleArtworkUrl } from '../utils/artwork';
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
  UploadCloud,
} from 'lucide-react-native';
import { Modal } from 'react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const SORT_OPTIONS = [
  { id: 'lifo', label: 'Recently Added (LIFO)', description: 'Most recently added tracks appear first' },
  { id: 'fifo', label: 'First Added (FIFO)', description: 'Earliest added tracks appear first' },
  { id: 'custom', label: 'Custom Order', description: 'Manual drag-and-drop order' },
  { id: 'title', label: 'Title (A to Z)', description: 'Alphabetical order by track name' },
];

export const PlaylistDetailScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { playlistId } = route.params;
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [playlist, setPlaylist] = useState<PlaylistData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPinned, setIsPinned] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [sortMode, setSortMode] = useState<'lifo' | 'fifo' | 'custom' | 'title'>(() => {
    if (playlistId === 'downloaded-tracks') return DownloadService.getSortMode();
    if (playlistId === 'liked-songs') return usePlayerStore.getState().likedSortMode;
    return 'custom';
  });
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Dark Theme Action Modal & Confirmation State
  const [actionModalVisible, setActionModalVisible] = useState(false);
  const [actionModalConfig, setActionModalConfig] = useState<{
    title: string;
    subtitle?: string;
    iconType?: 'downloads' | 'liked' | 'playlist';
    options: PlaylistActionOption[];
  }>({ title: '', options: [] });

  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    isDestructive?: boolean;
    onConfirm: () => void;
  }>({ title: '', message: '', onConfirm: () => {} });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  const playlistRef = useRef(playlist);
  playlistRef.current = playlist;

  const { height: SCREEN_HEIGHT } = Dimensions.get('window');
  const flatListRef = useRef<FlatList<any>>(null);
  const scrollOffsetRef = useRef(0);
  const initialScrollOffsetRef = useRef(0);
  const autoScrollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentDyRef = useRef(0);

  const dragStartIndexRef = useRef<number | null>(null);
  const currentHoverIndexRef = useRef<number | null>(null);
  const dragTranslateY = useRef(new Animated.Value(0)).current;
  const panRespondersRef = useRef<{ [key: number]: any }>({});

  const playTrack = usePlayerStore((s) => s.playTrack);
  const isShuffled = usePlayerStore((s) => s.isShuffled);
  const shufflePlay = usePlayerStore((s) => s.shufflePlay);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollTimerRef.current) {
      clearInterval(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }
  }, []);

  const ITEM_HEIGHT = 68;

  const updateHoverWithDelta = useCallback((contentDeltaY: number) => {
    const fromIdx = dragStartIndexRef.current;
    if (fromIdx === null) return;
    const total = playlistRef.current?.tracks?.length || 0;
    const currentHover = currentHoverIndexRef.current ?? fromIdx;

    const rawSlotDelta = contentDeltaY / ITEM_HEIGHT;
    // 8px hysteresis deadband prevents boundary oscillation
    const HYSTERESIS = 0.12;
    let targetHover = fromIdx;
    if (rawSlotDelta > 0) {
      targetHover = fromIdx + Math.floor(rawSlotDelta + 0.5 - (currentHover > fromIdx ? HYSTERESIS : -HYSTERESIS));
    } else if (rawSlotDelta < 0) {
      targetHover = fromIdx + Math.ceil(rawSlotDelta - 0.5 + (currentHover < fromIdx ? HYSTERESIS : -HYSTERESIS));
    }

    const newHover = Math.max(0, Math.min(total - 1, targetHover));
    if (newHover !== currentHoverIndexRef.current) {
      currentHoverIndexRef.current = newHover;
      setHoverIndex(newHover);
      try {
        Vibration.vibrate(14);
      } catch {}
    }
  }, []);

  const checkAutoScroll = useCallback((moveY: number) => {
    const TOP_ZONE = 230;
    const BOTTOM_ZONE = SCREEN_HEIGHT - 160;

    let speed = 0;
    if (moveY < TOP_ZONE) {
      speed = -Math.min(18, Math.max(5, Math.round((TOP_ZONE - moveY) / 5)));
    } else if (moveY > BOTTOM_ZONE) {
      speed = Math.min(18, Math.max(5, Math.round((moveY - BOTTOM_ZONE) / 5)));
    }

    if (speed === 0) {
      stopAutoScroll();
      return;
    }

    if (!autoScrollTimerRef.current) {
      autoScrollTimerRef.current = setInterval(() => {
        const nextOffset = Math.max(0, scrollOffsetRef.current + speed);
        scrollOffsetRef.current = nextOffset;
        flatListRef.current?.scrollToOffset({ offset: nextOffset, animated: false });

        const contentDelta = currentDyRef.current + (scrollOffsetRef.current - initialScrollOffsetRef.current);
        dragTranslateY.setValue(contentDelta);
        updateHoverWithDelta(contentDelta);
      }, 20);
    }
  }, [SCREEN_HEIGHT, stopAutoScroll, updateHoverWithDelta, dragTranslateY]);

  const getDragHandlers = useCallback((index: number) => {
    if (panRespondersRef.current[index]) {
      return panRespondersRef.current[index];
    }
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        try {
          Vibration.vibrate(25);
        } catch {}
        setScrollEnabled(false);
        dragStartIndexRef.current = index;
        currentHoverIndexRef.current = index;
        initialScrollOffsetRef.current = scrollOffsetRef.current;
        currentDyRef.current = 0;
        dragTranslateY.setValue(0);
        setDraggingIndex(index);
      },
      onPanResponderMove: (_, gesture) => {
        const fromIdx = dragStartIndexRef.current;
        if (fromIdx === null) return;
        currentDyRef.current = gesture.dy;

        const contentDelta = gesture.dy + (scrollOffsetRef.current - initialScrollOffsetRef.current);
        dragTranslateY.setValue(contentDelta);
        updateHoverWithDelta(contentDelta);
        checkAutoScroll(gesture.moveY);
      },
      onPanResponderRelease: () => {
        stopAutoScroll();
        const fromIdx = dragStartIndexRef.current;
        const toIdx = currentHoverIndexRef.current;

        if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
          // Magnetic docking animation: glide smoothly into destination slot before state commit
          const targetDropOffset = (toIdx - fromIdx) * ITEM_HEIGHT;
          Animated.spring(dragTranslateY, {
            toValue: targetDropOffset,
            tension: 280,
            friction: 24,
            useNativeDriver: true,
          }).start(async () => {
            dragStartIndexRef.current = null;
            setDraggingIndex(null);
            setHoverIndex(null);
            setScrollEnabled(true);
            dragTranslateY.setValue(0);

            try {
              Vibration.vibrate(20);
            } catch {}

            const currentTracks = playlistRef.current?.tracks || [];
            if (fromIdx < currentTracks.length && toIdx < currentTracks.length) {
              const updated = [...currentTracks];
              const [moved] = updated.splice(fromIdx, 1);
              updated.splice(toIdx, 0, moved);
              panRespondersRef.current = {};
              setPlaylist((prev) => (prev ? { ...prev, tracks: updated } : null));
              showToast(`Moved to position ${toIdx + 1}`);

              // Auto-save immediately to database or local storage
              if (playlistId === 'downloaded-tracks') {
                try {
                  const trackIds = updated
                    .map((t) => t.youtubeId || (t as any).id || (t as any)._id)
                    .filter(Boolean);
                  await DownloadService.reorderDownloadedTracks(trackIds);
                } catch (err) {
                  console.warn('[PlaylistDetail] Offline reorder failed:', err);
                }
              } else if (playlistId === 'liked-songs') {
                try {
                  usePlayerStore.getState().setLikedTracks(updated);
                } catch (err) {
                  console.warn('[PlaylistDetail] Liked tracks reorder failed:', err);
                }
              } else {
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
          });
        } else {
          // Snap back smoothly to original position
          Animated.spring(dragTranslateY, {
            toValue: 0,
            tension: 280,
            friction: 24,
            useNativeDriver: true,
          }).start(() => {
            dragStartIndexRef.current = null;
            setDraggingIndex(null);
            setHoverIndex(null);
            setScrollEnabled(true);
            dragTranslateY.setValue(0);
          });
        }
      },
      onPanResponderTerminate: () => {
        stopAutoScroll();
        dragStartIndexRef.current = null;
        setDraggingIndex(null);
        setHoverIndex(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);
      },
    }).panHandlers;

    panRespondersRef.current[index] = responder;
    return responder;
  }, [playlistId, dragTranslateY, stopAutoScroll, updateHoverWithDelta, checkAutoScroll, showToast]);

  const getSortLabel = (mode: string) => {
    switch (mode) {
      case 'lifo':
        return 'Recently Added (LIFO)';
      case 'fifo':
        return 'First Added (FIFO)';
      case 'title':
        return 'Title (A-Z)';
      case 'custom':
      default:
        return 'Custom Order';
    }
  };

  const handleSelectSortMode = async (mode: 'lifo' | 'fifo' | 'custom' | 'title') => {
    setSortMode(mode);
    setSortModalVisible(false);
    try {
      Vibration.vibrate(20);
    } catch {}

    if (playlistId === 'downloaded-tracks') {
      await DownloadService.setSortMode(mode);
      const offlineTracks = DownloadService.getAllDownloadedTracks();
      setPlaylist((prev) => (prev ? { ...prev, tracks: offlineTracks, trackCount: offlineTracks.length } : null));
      showToast(`Sorted by ${getSortLabel(mode)}`);
    } else if (playlistId === 'liked-songs') {
      usePlayerStore.getState().setLikedSortMode(mode);
      const sorted = usePlayerStore.getState().getSortedLikedTracks(mode);
      setPlaylist((prev) => (prev ? { ...prev, tracks: sorted, trackCount: sorted.length } : null));
      showToast(`Sorted by ${getSortLabel(mode)}`);
    } else {
      if (playlist && playlist.tracks) {
        let sorted = [...playlist.tracks];
        if (mode === 'title') {
          sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        } else if (mode === 'fifo') {
          sorted.reverse();
        }
        setPlaylist({ ...playlist, tracks: sorted });
        showToast(`Sorted by ${getSortLabel(mode)}`);
      }
    }
  };

  const loadPlaylist = useCallback(async () => {
    try {
      setLoading(true);

      // Handle offline downloaded special playlist
      if (playlistId === 'downloaded-tracks') {
        const offlineTracks = DownloadService.getAllDownloadedTracks();
        setSortMode(DownloadService.getSortMode());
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
        const likedTracks = usePlayerStore.getState().getSortedLikedTracks();
        setSortMode(usePlayerStore.getState().likedSortMode);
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

      // Handle virtual Uploaded Songs playlist (stored in MongoDB GridFS)
      if (playlistId === 'uploaded-tracks') {
        const uploadedTracks = await MusicApi.getUploadedTracks();
        setPlaylist({
          _id: 'uploaded-tracks',
          title: 'My Uploads',
          description: `${uploadedTracks.length} uploaded audio & video songs stored in database`,
          coverUrl: '',
          isFavorite: false,
          trackCount: uploadedTracks.length,
          tracks: uploadedTracks,
        });
        setIsPinned(DownloadService.isPinned('uploaded-tracks'));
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
        setSortMode(DownloadService.getSortMode());
        setPlaylist((prev) => (prev ? { ...prev, tracks: offlineTracks, trackCount: offlineTracks.length } : null));
      }
    });

    const unsubscribePlayer = usePlayerStore.subscribe((state, prevState) => {
      if (
        playlistId === 'liked-songs' &&
        (state.likedTracks !== prevState.likedTracks || state.likedSortMode !== prevState.likedSortMode)
      ) {
        const sorted = state.getSortedLikedTracks();
        setSortMode(state.likedSortMode);
        setPlaylist((prev) =>
          prev
            ? {
                ...prev,
                tracks: sorted,
                trackCount: sorted.length,
                coverUrl: sorted[0]?.thumbnailUrl || '',
                description: `${sorted.length} favorite tracks • 100% Offline Ready`,
              }
            : null,
        );
      }
    });

    const unsubscribeUploads = MusicApi.subscribeUploadedTracksChanged(() => {
      if (playlistId === 'uploaded-tracks') {
        loadPlaylist();
      }
    });

    return () => {
      unsubscribeDownload();
      unsubscribePlayer();
      unsubscribeUploads();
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

    // 1. Downloaded Music Page Header 3-Dots Logic (Pure AMOLED Dark Theme)
    if (playlistId === 'downloaded-tracks') {
      const storageSize = await DownloadService.getStorageSizeFormatted();
      const trackCount = playlist.tracks?.length || 0;

      setActionModalConfig({
        title: 'Downloaded Music',
        subtitle: `Offline Storage: ${storageSize} • ${trackCount} songs offline`,
        iconType: 'downloads',
        options: [
          {
            id: 'queue-all',
            label: 'Add All to Queue',
            icon: 'queue',
            onPress: () => {
              if (playlist.tracks && playlist.tracks.length > 0) {
                playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
                showToast(`Added ${playlist.tracks.length} offline songs to queue`);
              }
            },
          },
          {
            id: 'delete-all',
            label: 'Delete All Downloads',
            icon: 'delete',
            isDestructive: true,
            onPress: () => {
              setConfirmModalConfig({
                title: 'Delete All Downloads',
                message: `Are you sure you want to delete all ${trackCount} offline songs? This will free up ${storageSize} on your device.`,
                confirmLabel: 'Delete All',
                isDestructive: true,
                onConfirm: async () => {
                  await DownloadService.removeAllDownloads();
                  await loadPlaylist();
                  showToast('All offline downloads removed');
                },
              });
              setConfirmModalVisible(true);
            },
          },
        ],
      });
      setActionModalVisible(true);
      return;
    }

    // 2. Liked Songs Page Header 3-Dots Logic (Pure AMOLED Dark Theme)
    if (playlistId === 'liked-songs') {
      const trackCount = playlist.tracks?.length || 0;

      const options: PlaylistActionOption[] = [];

      if (!allDownloaded && trackCount > 0) {
        options.push({
          id: 'download-all',
          label: 'Download All Liked Songs',
          icon: 'download',
          onPress: () => {
            handleDownloadPlaylist();
          },
        });
      }

      options.push({
        id: 'queue-all',
        label: 'Add All to Queue',
        icon: 'queue',
        onPress: () => {
          if (playlist.tracks && playlist.tracks.length > 0) {
            playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
            showToast(`Added ${playlist.tracks.length} liked songs to queue`);
          }
        },
      });

      options.push({
        id: 'share',
        label: 'Share Liked Songs',
        icon: 'share',
        onPress: async () => {
          try {
            await Share.share({
              message: `Check out my ${trackCount} favorite songs on Doga Music!`,
            });
          } catch {}
        },
      });

      options.push({
        id: 'clear-all',
        label: 'Clear All Liked Songs',
        icon: 'clear',
        isDestructive: true,
        onPress: () => {
          setConfirmModalConfig({
            title: 'Clear Liked Songs',
            message:
              'Are you sure you want to remove all songs from your Liked Songs? (Offline downloaded files will not be deleted)',
            confirmLabel: 'Clear All',
            isDestructive: true,
            onConfirm: async () => {
              usePlayerStore.getState().clearLikedTracks();
              await loadPlaylist();
              showToast('Liked songs cleared');
            },
          });
          setConfirmModalVisible(true);
        },
      });

      setActionModalConfig({
        title: 'Liked Songs',
        subtitle: `${trackCount} favorite tracks • Auto-Playlist`,
        iconType: 'liked',
        options,
      });
      setActionModalVisible(true);
      return;
    }

    // 2b. Uploaded Songs Page Header 3-Dots Logic
    if (playlistId === 'uploaded-tracks') {
      const trackCount = playlist.tracks?.length || 0;
      const options: PlaylistActionOption[] = [
        {
          id: 'upload-new',
          label: 'Upload New Song / Video',
          icon: 'queue',
          onPress: () => setShowUploadModal(true),
        },
        {
          id: 'queue-all',
          label: 'Add All to Queue',
          icon: 'queue',
          onPress: () => {
            if (playlist.tracks && playlist.tracks.length > 0) {
              playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
              showToast(`Added ${playlist.tracks.length} uploaded songs to queue`);
            }
          },
        },
      ];

      if (!allDownloaded && trackCount > 0) {
        options.push({
          id: 'download-all',
          label: 'Download All Offline',
          icon: 'download',
          onPress: () => {
            handleDownloadPlaylist();
          },
        });
      }

      setActionModalConfig({
        title: 'My Uploads',
        subtitle: `${trackCount} uploaded songs stored in database`,
        iconType: 'playlist',
        options,
      });
      setActionModalVisible(true);
      return;
    }

    // 3. Normal / Custom Playlists Header 3-Dots Logic (Pure AMOLED Dark Theme)
    const trackCount = playlist.tracks?.length || 0;
    setActionModalConfig({
      title: playlist.title,
      subtitle: `${trackCount} songs`,
      iconType: 'playlist',
      options: [
        {
          id: 'queue-all',
          label: 'Add All to Queue',
          icon: 'queue',
          onPress: () => {
            if (playlist.tracks && playlist.tracks.length > 0) {
              playlist.tracks.forEach((t) => usePlayerStore.getState().addToQueue(t));
              showToast(`Added ${playlist.tracks.length} songs to queue`);
            }
          },
        },
        {
          id: 'share-playlist',
          label: 'Share Playlist',
          icon: 'share',
          onPress: async () => {
            try {
              await Share.share({
                message: `Check out "${playlist.title}" on Doga Music!`,
              });
            } catch {}
          },
        },
        {
          id: 'delete-playlist',
          label: 'Delete Playlist',
          icon: 'delete',
          isDestructive: true,
          onPress: () => {
            setConfirmModalConfig({
              title: 'Delete Playlist',
              message: `Are you sure you want to delete "${playlist.title}"?`,
              confirmLabel: 'Delete',
              isDestructive: true,
              onConfirm: async () => {
                try {
                  await MusicApi.deletePlaylist(playlistId);
                  navigation.goBack();
                } catch (e: any) {
                  showToast('Could not delete playlist');
                }
              },
            });
            setConfirmModalVisible(true);
          },
        },
      ],
    });
    setActionModalVisible(true);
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
      {isDesktop ? (
        <View style={styles.desktopHeroWrapper}>
          <TouchableOpacity
            style={styles.desktopBackButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}
          >
            <ChevronLeft size={20} color={colors.textPrimary} />
            <Text style={styles.desktopBackText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.desktopHeroRow}>
            {playlist?.coverUrl ? (
              <Image
                source={{ uri: upscaleArtworkUrl(playlist.coverUrl, 720) || playlist.coverUrl }}
                style={styles.desktopCover}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.desktopCover, styles.desktopCoverFallback]}>
                <Music2 size={60} color={colors.textSecondary} />
              </View>
            )}

            <View style={styles.desktopHeroDetails}>
              <Text style={styles.desktopPlaylistTag}>PLAYLIST</Text>
              <Text style={styles.desktopHeroTitle} numberOfLines={2}>
                {playlist?.title}
              </Text>

              {playlist?.description ? (
                <Text style={styles.desktopHeroDescription} numberOfLines={2}>
                  {playlist.description}
                </Text>
              ) : null}

              <Text style={styles.desktopHeroMeta}>
                Doga Pure • {tracks.length} songs • 100% Ad-Free
              </Text>

              {/* Desktop Actions */}
              <View style={styles.desktopActionRow}>
                <TouchableOpacity
                  style={styles.desktopPlayBtn}
                  onPress={handlePlayAll}
                  activeOpacity={0.85}
                >
                  <Play size={22} color="#000000" fill="#000000" style={{ marginLeft: 2 }} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.desktopRoundBtn, isShuffled && styles.desktopRoundBtnActive]}
                  onPress={handleShufflePlay}
                >
                  <Shuffle size={18} color={isShuffled ? colors.primary : colors.textSecondary} />
                </TouchableOpacity>

                {/* Sort Mode Pill */}
                <TouchableOpacity
                  style={styles.desktopSortPill}
                  onPress={() => setSortModalVisible(true)}
                >
                  <ArrowUpDown size={14} color={colors.primary} />
                  <Text style={styles.desktopSortPillText}>{getSortLabel(sortMode)}</Text>
                </TouchableOpacity>

                {/* Pin Button */}
                <TouchableOpacity
                  style={[styles.desktopRoundBtn, isPinned && styles.desktopRoundBtnActive]}
                  onPress={handleTogglePin}
                >
                  <Pin
                    size={17}
                    color={isPinned ? colors.primary : colors.textSecondary}
                    fill={isPinned ? colors.primary : 'transparent'}
                  />
                </TouchableOpacity>

                {/* Download Playlist Button */}
                {playlistId !== 'downloaded-tracks' && (
                  <TouchableOpacity
                    style={styles.desktopRoundBtn}
                    onPress={handleDownloadPlaylist}
                  >
                    {isDownloading ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : allDownloaded ? (
                      <CheckCircle2 size={18} color={colors.primary} />
                    ) : (
                      <ArrowDownToLine size={18} color={colors.textSecondary} />
                    )}
                  </TouchableOpacity>
                )}

                {/* Upload Button when inside My Uploads */}
                {playlistId === 'uploaded-tracks' && (
                  <TouchableOpacity
                    style={styles.desktopSortPill}
                    onPress={() => setShowUploadModal(true)}
                  >
                    <UploadCloud size={15} color="#38BDF8" />
                    <Text style={[styles.desktopSortPillText, { color: '#38BDF8' }]}>Upload Song</Text>
                  </TouchableOpacity>
                )}

                {/* 3-dots More Options */}
                <TouchableOpacity
                  style={styles.desktopRoundBtn}
                  onPress={handlePlaylistMore}
                >
                  <MoreVertical size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Desktop Table Header */}
          <View style={styles.desktopTableHeader}>
            <Text style={styles.desktopThIndex}>#</Text>
            <Text style={styles.desktopThTitle}>TITLE</Text>
            <Text style={styles.desktopThDuration}>DURATION / ACTIONS</Text>
          </View>
        </View>
      ) : (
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
                <Image
                  source={{ uri: upscaleArtworkUrl(playlist.coverUrl, 720) || playlist.coverUrl }}
                  style={styles.cover}
                  resizeMode="cover"
                />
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

              {/* Quick Upload Button inside My Uploads */}
              {playlistId === 'uploaded-tracks' && (
                <TouchableOpacity
                  style={styles.actionIcon}
                  onPress={() => setShowUploadModal(true)}
                  delayPressIn={0}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <UploadCloud size={21} color="#38BDF8" />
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

          {/* Sleek Sort Bar (Pill & Drag Order Hint) */}
          <View style={styles.sortBar}>
            <TouchableOpacity
              style={styles.sortPill}
              onPress={() => setSortModalVisible(true)}
              activeOpacity={0.8}
            >
              <ArrowUpDown size={13} color={colors.primary} />
              <Text style={styles.sortPillText}>{getSortLabel(sortMode)}</Text>
            </TouchableOpacity>
            <Text style={styles.sortSubText}>
              {sortMode === 'custom' ? 'Drag = to reorder' : 'Tap to change order'}
            </Text>
          </View>
        </>
      )}
    </>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      <FlatList
        ref={flatListRef}
        style={styles.list}
        scrollEnabled={scrollEnabled}
        data={tracks}
        keyExtractor={(track, idx) => track.youtubeId || (track as any).id || String(idx)}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        renderItem={({ item, index }) => {
          const isItemDragging = draggingIndex === index;
          const isDropTarget = hoverIndex === index && draggingIndex !== null && draggingIndex !== index;
          return (
            <TrackItem
              track={item}
              index={index}
              queue={tracks}
              playlistId={playlistId}
              onTrackRemoved={loadPlaylist}
              isReordering={true}
              isDragging={isItemDragging}
              isDropTarget={isDropTarget}
              draggingIndex={draggingIndex}
              hoverIndex={hoverIndex}
              dragHandlers={getDragHandlers(index)}
              style={
                isItemDragging
                  ? {
                      transform: [{ translateY: dragTranslateY }, { scale: 1.03 }],
                      zIndex: 99999,
                      elevation: 50,
                    }
                  : undefined
              }
            />
          );
        }}
        ListHeaderComponent={renderHeader}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android' && draggingIndex === null}
        contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopListContent]}
        showsVerticalScrollIndicator={Platform.OS === 'web'}
      />

      {/* AMOLED Dark Theme Header Options Modal */}
      <PlaylistActionModal
        visible={actionModalVisible}
        title={actionModalConfig.title}
        subtitle={actionModalConfig.subtitle}
        iconType={actionModalConfig.iconType}
        options={actionModalConfig.options}
        onClose={() => setActionModalVisible(false)}
      />

      {/* AMOLED Dark Theme Destructive Confirmation Dialog */}
      <DarkConfirmModal
        visible={confirmModalVisible}
        title={confirmModalConfig.title}
        message={confirmModalConfig.message}
        confirmLabel={confirmModalConfig.confirmLabel}
        cancelLabel={confirmModalConfig.cancelLabel}
        isDestructive={confirmModalConfig.isDestructive}
        onConfirm={confirmModalConfig.onConfirm}
        onCancel={() => setConfirmModalVisible(false)}
      />

      <UploadTrackModal
        visible={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        defaultPlaylistId={playlistId}
        onSuccess={() => {
          loadPlaylist();
          showToast('Song uploaded and saved to DB!');
        }}
      />

      {/* AMOLED Dark Theme Sort Selection Modal */}
      <Modal
        visible={sortModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.sortModalOverlay}
          activeOpacity={1}
          onPress={() => setSortModalVisible(false)}
        >
          <View style={styles.sortModalSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.sheetHandle} />
            <View style={styles.sortModalHeader}>
              <View style={styles.sortHeaderIconBox}>
                <ArrowUpDown size={18} color={colors.primary} />
              </View>
              <View style={{ marginLeft: 10 }}>
                <Text style={styles.sortModalTitle}>Sort Tracks</Text>
                <Text style={styles.sortModalSubtitle}>
                  {playlistId === 'downloaded-tracks'
                    ? 'Downloaded Music'
                    : playlistId === 'liked-songs'
                    ? 'Liked Songs'
                    : playlistId === 'uploaded-tracks'
                    ? 'My Uploads'
                    : playlist?.title || 'Playlist'}
                </Text>
              </View>
            </View>

            {SORT_OPTIONS.map((opt) => {
              const isSelected = sortMode === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.sortOptionRow, isSelected && styles.sortOptionRowSelected]}
                  onPress={() => handleSelectSortMode(opt.id as any)}
                  activeOpacity={0.7}
                >
                  <View style={styles.sortOptionTextCol}>
                    <Text style={[styles.sortOptionLabel, isSelected && styles.sortOptionLabelSelected]}>
                      {opt.label}
                    </Text>
                    <Text style={styles.sortOptionDesc}>{opt.description}</Text>
                  </View>
                  {isSelected && <Check size={18} color={colors.primary} strokeWidth={2.8} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Sleek Floating AMOLED Dark Toast Notification */}
      {toastMessage ? (
        <View style={styles.toastContainer} pointerEvents="none">
          <CheckCircle2 size={16} color={colors.primary} />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}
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
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  desktopListContent: {
    paddingHorizontal: 32,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 60,
  },
  desktopHeroWrapper: {
    paddingTop: 24,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#17201B',
    marginBottom: 12,
  },
  desktopBackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 18,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  desktopBackText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  desktopHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 28,
  },
  desktopCover: {
    width: 200,
    height: 200,
    borderRadius: 8,
    backgroundColor: '#1E2521',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
  },
  desktopCoverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopHeroDetails: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  desktopPlaylistTag: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  desktopHeroTitle: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  desktopHeroDescription: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 8,
  },
  desktopHeroMeta: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 16,
  },
  desktopActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  desktopPlayBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  desktopRoundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopRoundBtnActive: {
    backgroundColor: 'rgba(29, 185, 84, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.35)',
  },
  desktopSortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  desktopSortPillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  desktopTableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#17201B',
    marginTop: 20,
  },
  desktopThIndex: {
    width: 44,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  desktopThTitle: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  desktopThDuration: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textAlign: 'right',
    paddingRight: 16,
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
  toastContainer: {
    position: 'absolute',
    bottom: 95,
    alignSelf: 'center',
    backgroundColor: '#161A17',
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.35)',
    borderRadius: radii.full,
    paddingVertical: 10,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 9999,
  },
  toastText: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  sortBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.3)',
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sortPillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  sortSubText: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  sortModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  sortModalSheet: {
    backgroundColor: '#121614',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  sortModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  sortHeaderIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(25, 198, 106, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortModalTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  sortModalSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    marginTop: 6,
  },
  sortOptionRowSelected: {
    backgroundColor: 'rgba(25, 198, 106, 0.08)',
  },
  sortOptionTextCol: {
    flex: 1,
  },
  sortOptionLabel: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  sortOptionLabelSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  sortOptionDesc: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
