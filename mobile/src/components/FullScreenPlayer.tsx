import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Modal,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Dimensions,
  ActivityIndicator,
  Platform,
  PanResponder,
  Animated,
  Easing,
  Vibration,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Slider from '@react-native-community/slider';
import { usePlayerStore, getTrackIdentifier } from '../store/playerStore';
import { MusicApi, TrackData } from '../api/client';
import { DownloadService } from '../services/downloadService';
import {
  ChevronDown,
  ChevronUp,
  MoreVertical,
  Heart,
  Shuffle,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Repeat,
  Repeat1,
  FileText,
  Music2,
  RotateCcw,
  RotateCw,
  Sparkles,
  ListMusic,
  Volume2,
  Radio,
  Moon,
  Plus,
  Trash2,
  Smartphone,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';
import { useModalStore } from '../store/modalStore';
import { TrackActionModal } from './TrackActionModal';
import { useOrientation } from '../services/orientationService';
import { getTrackArtworkCandidates, needsLetterboxCrop } from '../utils/artwork';

type PlayerTab = 'song' | 'queue' | 'similar' | 'lyrics';

const QUEUE_ROW_HEIGHT = 68; // 64px row + 4px vertical margin

const getQueueShiftOffset = (
  idx?: number,
  draggingIdx?: number | null,
  hoverIdx?: number | null
): number => {
  if (
    idx === undefined ||
    draggingIdx === null ||
    draggingIdx === undefined ||
    hoverIdx === null ||
    hoverIdx === undefined
  ) {
    return 0;
  }
  if (idx === draggingIdx) return 0;
  if (draggingIdx < hoverIdx) {
    if (idx > draggingIdx && idx <= hoverIdx) return -QUEUE_ROW_HEIGHT;
  } else if (draggingIdx > hoverIdx) {
    if (idx >= hoverIdx && idx < draggingIdx) return QUEUE_ROW_HEIGHT;
  }
  return 0;
};

interface QueueTrackRowProps {
  track: TrackData;
  index?: number;
  itemIndex?: number;
  isActive?: boolean;
  onPress: () => void;
  onMorePress?: () => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  dragHandlers?: any;
  animatedStyle?: any;
  draggingQueueIdx?: number | null;
  dragTargetIdx?: number | null;
}

const AnimatedQueueTouchable = Animated.createAnimatedComponent(TouchableOpacity);

const QueueTrackRowComponent: React.FC<QueueTrackRowProps> = ({
  track,
  index,
  itemIndex,
  isActive = false,
  onPress,
  onMorePress,
  canReorder = false,
  isDragging = false,
  isDropTarget = false,
  dragHandlers,
  animatedStyle,
  draggingQueueIdx = null,
  dragTargetIdx = null,
}) => {
  const [imgErrLevel, setImgErrLevel] = useState(0);
  const tId = getTrackIdentifier(track);

  useEffect(() => {
    setImgErrLevel(0);
  }, [tId]);

  // Silky smooth displacement animation with native cubic easing (matches YouTube Music)
  const shiftAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (
      draggingQueueIdx === null ||
      draggingQueueIdx === undefined ||
      dragTargetIdx === null ||
      dragTargetIdx === undefined ||
      itemIndex === undefined ||
      isDragging
    ) {
      Animated.timing(shiftAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }

    const targetOffset = getQueueShiftOffset(itemIndex, draggingQueueIdx, dragTargetIdx);

    Animated.timing(shiftAnim, {
      toValue: targetOffset,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [draggingQueueIdx, dragTargetIdx, itemIndex, isDragging, shiftAnim]);

  // Use locally cached artwork for offline support, falling back cleanly through fast reliable URLs
  const localArtwork = DownloadService.getLocalArtworkUri(tId);
  const thumbCandidates = getTrackArtworkCandidates(track, 200, localArtwork);
  const uri = thumbCandidates.length > 0 ? thumbCandidates[Math.min(imgErrLevel, thumbCandidates.length - 1)] : null;
  const cropLetterbox = needsLetterboxCrop(uri);

  return (
    <Animated.View
      style={[
        styles.queueRow,
        isActive && styles.queueRowActive,
        !isDragging && { transform: [{ translateY: shiftAnim }] },
        isDragging && styles.queueRowDragging,
        animatedStyle,
      ]}
    >
      <TouchableOpacity
        style={styles.queueMainPressable}
        activeOpacity={0.75}
        delayPressIn={0}
        onPress={onPress}
      >
        {/* Left Indicator: Volume Wave if active, else Queue Index Number */}
        {isActive ? (
          <View style={styles.queueIndexWrapper}>
            <Volume2 size={16} color={colors.primary} />
          </View>
        ) : typeof index === 'number' ? (
          <View style={styles.queueIndexWrapper}>
            <Text style={styles.queueIndexText}>{index}</Text>
          </View>
        ) : null}

        {/* Thumbnail with duration badge */}
        <View style={styles.queueThumbWrapper}>
          {uri ? (
            <Image
              key={uri}
              source={{ uri }}
              style={[styles.queueThumb, cropLetterbox && { transform: [{ scale: 1.34 }] }]}
              resizeMode="cover"
              onError={() => setImgErrLevel((l) => l + 1)}
            />
          ) : (
            <View style={styles.queueThumbFallback}>
              <Music2 size={16} color={colors.textMuted} />
            </View>
          )}
          {track.durationFormatted ? (
            <View style={styles.thumbDurationBadge}>
              <Text style={styles.thumbDurationText}>{track.durationFormatted}</Text>
            </View>
          ) : null}
        </View>

        {/* Track Info */}
        <View style={styles.queueInfo}>
          <Text style={[styles.queueTitle, isActive && styles.queueTitleActive]} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={styles.queueArtist} numberOfLines={1}>
            {track.artist || 'Doga Pure Audio'}
          </Text>
        </View>
      </TouchableOpacity>

      {/* Options Menu Button */}
      {onMorePress && (
        <TouchableOpacity
          style={styles.queueMoreBtn}
          onPress={onMorePress}
          hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
        >
          <MoreVertical size={18} color={colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* YouTube-style Dedicated Drag Handle (on the right) */}
      {canReorder && (
        <View
          {...(dragHandlers || {})}
          style={styles.queueDragHandle}
          hitSlop={{ top: 16, bottom: 16, left: 14, right: 16 }}
        >
          <View style={[styles.queueDragBar, isDragging && styles.queueDragBarActive]} />
          <View style={[styles.queueDragBar, isDragging && styles.queueDragBarActive]} />
        </View>
      )}
    </Animated.View>
  );
};

const QueueTrackRow = React.memo(QueueTrackRowComponent, (prev, next) => {
  if (prev.isActive !== next.isActive) return false;
  if (prev.canReorder !== next.canReorder) return false;
  if (prev.isDragging !== next.isDragging) return false;
  if (prev.isDropTarget !== next.isDropTarget) return false;
  if (prev.index !== next.index) return false;
  if (prev.itemIndex !== next.itemIndex) return false;
  if (prev.animatedStyle !== next.animatedStyle) return false;

  const prevId = getTrackIdentifier(prev.track);
  const nextId = getTrackIdentifier(next.track);
  if (prevId !== nextId || prev.track.title !== next.track.title) return false;

  const prevShift = getQueueShiftOffset(prev.itemIndex, prev.draggingQueueIdx, prev.dragTargetIdx);
  const nextShift = getQueueShiftOffset(next.itemIndex, next.draggingQueueIdx, next.dragTargetIdx);
  if (prevShift !== nextShift) return false;

  return true;
});

export const FullScreenPlayer: React.FC = () => {
  const {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isLoading,
    positionMs,
    durationMs,
    isFullScreen,
    isShuffled,
    repeatMode,
    likedTrackIds,
    sleepTimerType,
    sleepTimerRemainingSeconds,
    setFullScreen,
    togglePlayPause,
    playTrack,
    nextTrack,
    previousTrack,
    seekTo,
    seekForward,
    seekBackward,
    toggleLike,
    toggleShuffle,
    toggleRepeat,
    startMix,
    addToQueue,
    reorderUpcomingTrack,
  } = usePlayerStore();

  const {
    width: windowWidth,
    height: windowHeight,
    isLandscape,
    orientationMode,
    toggleOrientation,
  } = useOrientation();

  const isDesktopWeb = Platform.OS === 'web' && windowWidth >= 900;

  const artworkSize = isDesktopWeb
    ? Math.min(Math.max(windowHeight - 330, 240), 380)
    : isLandscape
      ? Math.min(Math.max(windowHeight - 120, 180), Math.floor(windowWidth * 0.38))
      : Math.min(windowWidth - 64, windowHeight < 750 ? 270 : 320);

  const {
    isTrackModalVisible,
    selectedTrack,
    playlistId: modalPlaylistId,
    closeTrackModal,
    onTrackRemoved,
  } = useModalStore();

  const [activeTab, setActiveTab] = useState<PlayerTab>('song');
  const [desktopRightTab, setDesktopRightTab] = useState<'queue' | 'similar' | 'lyrics'>('queue');
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [relatedTracks, setRelatedTracks] = useState<TrackData[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  // Local drag state for smooth unhindered scrubber dragging
  const [isDragging, setIsDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);

  const trackId = currentTrack ? getTrackIdentifier(currentTrack) : '';
  const isLiked = likedTrackIds.includes(trackId);

  // Artwork multi-tier fallback error level
  const [artworkErrorLevel, setArtworkErrorLevel] = useState(0);

  useEffect(() => {
    setArtworkErrorLevel(0);
    setIsDragging(false);
    setDragValue(0);
  }, [trackId]);

  const artworkCandidates = useMemo(
    () => getTrackArtworkCandidates(currentTrack, 800, DownloadService.getLocalArtworkUri(trackId)),
    [currentTrack, trackId],
  );
  const artworkUri = artworkCandidates.length > 0
    ? artworkCandidates[Math.min(artworkErrorLevel, artworkCandidates.length - 1)]
    : null;
  const cropHeroBars = needsLetterboxCrop(artworkUri);

  // Fetch lyrics only when player is open AND lyrics tab is selected
  useEffect(() => {
    const needsLyrics = isFullScreen && (activeTab === 'lyrics' || (isDesktopWeb && desktopRightTab === 'lyrics'));
    if (trackId && needsLyrics) {
      setLoadingLyrics(true);
      MusicApi.getLyrics(trackId)
        .then((res) => {
          setLyrics(res.plainLyrics || 'Lyrics are not available for this track.');
        })
        .catch(() => {
          setLyrics('Could not load lyrics for this track.');
        })
        .finally(() => setLoadingLyrics(false));
    }
  }, [trackId, isFullScreen, activeTab, isDesktopWeb, desktopRightTab]);

  // Fetch related / recommended tracks only when full-screen player is actually opened
  useEffect(() => {
    if (isFullScreen && trackId) {
      setLoadingRelated(true);
      MusicApi.getRelatedTracks(trackId)
        .then((tracks) => {
          const filtered = tracks.filter((t) => {
            const id = getTrackIdentifier(t);
            return id !== trackId;
          });
          setRelatedTracks(filtered);
        })
        .catch(() => setRelatedTracks([]))
        .finally(() => setLoadingRelated(false));
    }
  }, [isFullScreen, trackId]);

  // Calculate upcoming playlist queue items
  const curIdx = currentIndex >= 0 ? currentIndex : queue.findIndex((t) => {
    return getTrackIdentifier(t) === trackId;
  });
  const upcomingQueueTracks = curIdx >= 0 ? queue.slice(curIdx + 1) : [];

  const queueScrollViewRef = useRef<ScrollView>(null);
  const queueScrollOffsetRef = useRef(0);
  const queueInitialScrollOffsetRef = useRef(0);
  const queueAutoScrollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const queueCurrentDyRef = useRef(0);

  const [draggingQueueIdx, setDraggingQueueIdx] = useState<number | null>(null);
  const [dragTargetIdx, setDragTargetIdx] = useState<number | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const dragStartQueueIdxRef = useRef<number | null>(null);
  const currentHoverQueueIdxRef = useRef<number | null>(null);
  const initialQueueRef = useRef<TrackData[]>([]);
  const upcomingQueueRef = useRef<TrackData[]>(upcomingQueueTracks);
  upcomingQueueRef.current = upcomingQueueTracks;
  const dragTranslateY = useRef(new Animated.Value(0)).current;
  const queuePanRespondersRef = useRef<{ [key: number]: any }>({});

  const stopQueueAutoScroll = useCallback(() => {
    if (queueAutoScrollTimerRef.current) {
      clearInterval(queueAutoScrollTimerRef.current);
      queueAutoScrollTimerRef.current = null;
    }
  }, []);

  const updateQueueHoverWithDelta = useCallback((contentDeltaY: number) => {
    const fromIdx = dragStartQueueIdxRef.current;
    if (fromIdx === null) return;
    const ITEM_HEIGHT = 68;
    const total = upcomingQueueRef.current?.length || 0;
    const currentHover = currentHoverQueueIdxRef.current ?? fromIdx;

    const rawSlotDelta = contentDeltaY / ITEM_HEIGHT;
    // 8px hysteresis deadband
    const HYSTERESIS = 0.12;
    let targetHover = fromIdx;
    if (rawSlotDelta > 0) {
      targetHover = fromIdx + Math.floor(rawSlotDelta + 0.5 - (currentHover > fromIdx ? HYSTERESIS : -HYSTERESIS));
    } else if (rawSlotDelta < 0) {
      targetHover = fromIdx + Math.ceil(rawSlotDelta - 0.5 + (currentHover < fromIdx ? HYSTERESIS : -HYSTERESIS));
    }

    const newHover = Math.max(0, Math.min(total - 1, targetHover));
    if (newHover !== currentHoverQueueIdxRef.current) {
      currentHoverQueueIdxRef.current = newHover;
      setDragTargetIdx(newHover);
      try {
        Vibration.vibrate(14);
      } catch { }
    }
  }, []);

  const checkQueueAutoScroll = useCallback((moveY: number) => {
    const TOP_ZONE = 180;
    const BOTTOM_ZONE = windowHeight - 120;

    let speed = 0;
    if (moveY < TOP_ZONE) {
      speed = -Math.min(18, Math.max(5, Math.round((TOP_ZONE - moveY) / 5)));
    } else if (moveY > BOTTOM_ZONE) {
      speed = Math.min(18, Math.max(5, Math.round((moveY - BOTTOM_ZONE) / 5)));
    }

    if (speed === 0) {
      stopQueueAutoScroll();
      return;
    }

    if (!queueAutoScrollTimerRef.current) {
      queueAutoScrollTimerRef.current = setInterval(() => {
        const nextOffset = Math.max(0, queueScrollOffsetRef.current + speed);
        queueScrollOffsetRef.current = nextOffset;
        queueScrollViewRef.current?.scrollTo({ y: nextOffset, animated: false });

        const contentDelta = queueCurrentDyRef.current + (queueScrollOffsetRef.current - queueInitialScrollOffsetRef.current);
        dragTranslateY.setValue(contentDelta);
        updateQueueHoverWithDelta(contentDelta);
      }, 20);
    }
  }, [windowHeight, stopQueueAutoScroll, updateQueueHoverWithDelta, dragTranslateY]);

  // Header PanResponder for smooth drag-down-to-dismiss gesture
  const headerDismissPanResponder = useMemo(() => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => {
        return gesture.dy > 12 && Math.abs(gesture.dx) < Math.abs(gesture.dy);
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 50 || gesture.vy > 0.45) {
          try {
            Vibration.vibrate(20);
          } catch { }
          setFullScreen(false);
        }
      },
    });
  }, [setFullScreen]);

  const getQueueDragHandlers = useCallback((idx: number) => {
    if (queuePanRespondersRef.current[idx]) {
      return queuePanRespondersRef.current[idx];
    }
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: () => {
        try {
          Vibration.vibrate(25);
        } catch { }
        setScrollEnabled(false);
        dragStartQueueIdxRef.current = idx;
        currentHoverQueueIdxRef.current = idx;
        queueInitialScrollOffsetRef.current = queueScrollOffsetRef.current;
        queueCurrentDyRef.current = 0;
        initialQueueRef.current = [...upcomingQueueRef.current];
        dragTranslateY.setValue(0);
        setDraggingQueueIdx(idx);
        setDragTargetIdx(idx);
      },
      onPanResponderMove: (_, gesture) => {
        const fromIdx = dragStartQueueIdxRef.current;
        if (fromIdx === null || initialQueueRef.current.length === 0) return;

        queueCurrentDyRef.current = gesture.dy;
        const contentDelta = gesture.dy + (queueScrollOffsetRef.current - queueInitialScrollOffsetRef.current);
        dragTranslateY.setValue(contentDelta);
        updateQueueHoverWithDelta(contentDelta);
        checkQueueAutoScroll(gesture.moveY);
      },
      onPanResponderRelease: () => {
        stopQueueAutoScroll();
        const fromIdx = dragStartQueueIdxRef.current;
        const toIdx = currentHoverQueueIdxRef.current;

        if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
          // Magnetic docking animation: glide smoothly into destination slot before state commit
          const targetDropOffset = (toIdx - fromIdx) * QUEUE_ROW_HEIGHT;
          Animated.spring(dragTranslateY, {
            toValue: targetDropOffset,
            tension: 280,
            friction: 24,
            useNativeDriver: true,
          }).start(() => {
            dragStartQueueIdxRef.current = null;
            setDraggingQueueIdx(null);
            setDragTargetIdx(null);
            setScrollEnabled(true);
            dragTranslateY.setValue(0);
            queuePanRespondersRef.current = {};
            try {
              Vibration.vibrate(20);
            } catch { }
            usePlayerStore.getState().reorderUpcomingTrackRange(fromIdx, toIdx);
          });
        } else {
          // Snap back smoothly to original position
          Animated.spring(dragTranslateY, {
            toValue: 0,
            tension: 280,
            friction: 24,
            useNativeDriver: true,
          }).start(() => {
            dragStartQueueIdxRef.current = null;
            setDraggingQueueIdx(null);
            setDragTargetIdx(null);
            setScrollEnabled(true);
            dragTranslateY.setValue(0);
          });
        }
      },
      onPanResponderTerminate: () => {
        stopQueueAutoScroll();
        dragStartQueueIdxRef.current = null;
        setDraggingQueueIdx(null);
        setDragTargetIdx(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);
      },
    }).panHandlers;

    queuePanRespondersRef.current[idx] = responder;
    return responder;
  }, [dragTranslateY, stopQueueAutoScroll, updateQueueHoverWithDelta, checkQueueAutoScroll]);

  const handleOpenTrackModal = (trackToManage: TrackData, contextPlaylistId?: string) => {
    useModalStore.getState().openTrackModal(trackToManage, contextPlaylistId);
  };

  const handleAddAllSimilarToQueue = () => {
    relatedTracks.forEach((t) => addToQueue(t));
    if (isDesktopWeb) {
      setDesktopRightTab('queue');
    } else {
      setActiveTab('queue');
    }
  };

  if (!currentTrack) return null;

  const formatTime = (ms: number | null | undefined): string => {
    if (typeof ms !== 'number' || isNaN(ms) || !isFinite(ms) || ms < 0) {
      return '0:00';
    }
    const totalSeconds = Math.floor(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const rawPosition = isDragging ? dragValue : positionMs;
  const displayPosition = typeof rawPosition === 'number' && !isNaN(rawPosition) && isFinite(rawPosition)
    ? Math.max(0, rawPosition)
    : 0;

  const renderQueuePanel = () => (
    <ScrollView
      ref={queueScrollViewRef}
      style={styles.panelScroll}
      scrollEnabled={scrollEnabled}
      onScroll={(e) => {
        queueScrollOffsetRef.current = e.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
      contentContainerStyle={[styles.fullQueueScrollContent, !isDesktopWeb && styles.centeredWebContainer]}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
    >
      {/* Queue Header with Clear Queue */}
      <View style={styles.queueTopHeader}>
        <View style={styles.queueTopTitleRow}>
          <Text style={styles.queueMainTitle}>Queue</Text>
          <View style={styles.queueBadgeCount}>
            <Text style={styles.queueBadgeCountText}>
              {upcomingQueueTracks.length + 1} tracks
            </Text>
          </View>
        </View>
        {upcomingQueueTracks.length > 0 && (
          <TouchableOpacity
            style={styles.clearQueueBtn}
            onPress={() => {
              if (Platform.OS === 'web') {
                usePlayerStore.getState().clearQueue();
                return;
              }
              Alert.alert(
                'Clear Queue',
                'Are you sure you want to clear all upcoming songs from the queue?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear',
                    style: 'destructive',
                    onPress: () => {
                      usePlayerStore.getState().clearQueue();
                    },
                  },
                ]
              );
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Trash2 size={15} color={colors.error || '#EF4444'} />
            <Text style={styles.clearQueueText}>Clear Queue</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* SECTION A: NOW PLAYING */}
      <View style={styles.queueSectionHeader}>
        <Text style={styles.queueSectionTitle}>NOW PLAYING</Text>
      </View>
      <QueueTrackRow
        track={currentTrack}
        isActive={true}
        onPress={() => { }}
        onMorePress={() => handleOpenTrackModal(currentTrack, 'queue')}
      />

      {/* SECTION B: UP NEXT */}
      <View style={styles.queueSectionHeader}>
        <Text style={styles.queueSectionTitle}>
          {upcomingQueueTracks.length > 0
            ? `PLAYING NEXT (${upcomingQueueTracks.length})`
            : 'PLAYING NEXT'}
        </Text>
      </View>

      {upcomingQueueTracks.length > 0 ? (
        upcomingQueueTracks.map((t, idx) => (
          <QueueTrackRow
            key={getTrackIdentifier(t) || idx}
            index={idx + 1}
            itemIndex={idx}
            track={t}
            onPress={() => playTrack(t)}
            onMorePress={() => handleOpenTrackModal(t, 'queue')}
            canReorder={true}
            isDragging={draggingQueueIdx === idx}
            isDropTarget={dragTargetIdx === idx && draggingQueueIdx !== null && draggingQueueIdx !== idx}
            draggingQueueIdx={draggingQueueIdx}
            dragTargetIdx={dragTargetIdx}
            dragHandlers={getQueueDragHandlers(idx)}
            animatedStyle={
              draggingQueueIdx === idx
                ? { transform: [{ translateY: dragTranslateY }, { scale: 1.035 }], zIndex: 9999 }
                : undefined
            }
          />
        ))
      ) : (
        <View style={styles.queueEmptyCard}>
          <Text style={styles.queueEmptyText}>End of playlist. Similar tracks will play next.</Text>
        </View>
      )}

      {/* Autoplay Similar Songs Preview at bottom of Queue */}
      {relatedTracks.length > 0 && (
        <>
          <View style={styles.queueGroupHeaderWithAction}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Radio size={16} color={colors.primary} />
              <Text style={styles.queueGroupTitle}>Autoplay Similar</Text>
            </View>
            <TouchableOpacity
              onPress={() => (isDesktopWeb ? setDesktopRightTab('similar') : setActiveTab('similar'))}
            >
              <Text style={styles.viewAllText}>View All ({relatedTracks.length})</Text>
            </TouchableOpacity>
          </View>

          {relatedTracks.slice(0, 5).map((t, idx) => (
            <QueueTrackRow
              key={`q-rel-${getTrackIdentifier(t) || idx}`}
              track={t}
              onPress={() => playTrack(t, [...queue, ...relatedTracks])}
              onMorePress={() => handleOpenTrackModal(t)}
            />
          ))}
        </>
      )}
    </ScrollView>
  );

  const renderSimilarPanel = () => (
    <ScrollView
      style={styles.panelScroll}
      contentContainerStyle={[styles.fullQueueScrollContent, !isDesktopWeb && styles.centeredWebContainer]}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
    >
      {/* Similar Radio Header Banner */}
      <View style={styles.similarBannerCard}>
        <View style={styles.similarBannerInfo}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Radio size={16} color={colors.primary} />
            <Text style={styles.similarBannerTag}>YouTube Music Auto-Mix</Text>
          </View>
          <Text style={styles.similarBannerTitle}>Similar to "{currentTrack.title}"</Text>
          <Text style={styles.similarBannerSub}>
            Continuous algorithmic mix inspired by {currentTrack.artist || 'this track'}
          </Text>
        </View>

        {/* Banner Actions: Start Mix / Add All */}
        <View style={styles.similarBannerActions}>
          <TouchableOpacity
            style={styles.startMixBtn}
            activeOpacity={0.85}
            onPress={() => startMix(currentTrack)}
          >
            <Radio size={16} color={colors.textDark} />
            <Text style={styles.startMixBtnText}>Start Radio</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.addAllBtn}
            activeOpacity={0.85}
            onPress={handleAddAllSimilarToQueue}
          >
            <Plus size={16} color={colors.textPrimary} />
            <Text style={styles.addAllBtnText}>Add All to Queue</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Recommendations List */}
      <View style={styles.queueGroupHeader}>
        <Text style={styles.queueGroupTitle}>Recommended Tracks</Text>
      </View>

      {loadingRelated ? (
        <View style={styles.queueLoadingBox}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.queueLoadingText}>Fetching YouTube Music recommendations...</Text>
        </View>
      ) : relatedTracks.length > 0 ? (
        relatedTracks.map((t, idx) => (
          <QueueTrackRow
            key={`sim-row-${getTrackIdentifier(t) || idx}`}
            track={t}
            onPress={() => playTrack(t, [...queue, ...relatedTracks])}
            onMorePress={() => handleOpenTrackModal(t)}
          />
        ))
      ) : (
        <Text style={styles.queueEmptyText}>No similar tracks found for this song.</Text>
      )}
    </ScrollView>
  );

  const renderLyricsPanel = () => (
    <ScrollView
      style={styles.panelScroll}
      contentContainerStyle={[styles.lyricsScrollContent, !isDesktopWeb && styles.centeredWebContainer]}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
    >
      <Text style={styles.lyricsTrackTitle}>{currentTrack.title}</Text>
      <Text style={styles.lyricsTrackArtist}>{currentTrack.artist}</Text>

      <View style={styles.lyricsTextBox}>
        {loadingLyrics ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 60 }} />
        ) : (
          <Text style={styles.lyricsMainText}>{lyrics}</Text>
        )}
      </View>
    </ScrollView>
  );

  return (
    <Modal
      visible={isFullScreen}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => setFullScreen(false)}
    >
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={colors.playerGradient}
        style={styles.gradientContainer}
      >
        <SafeAreaView style={styles.safeArea}>
          {/* Top Bar Header */}
          <View style={styles.header} {...(headerDismissPanResponder?.panHandlers || {})}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => setFullScreen(false)}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            >
              <ChevronDown size={28} color={colors.textPrimary} />
            </TouchableOpacity>

            {/* Segmented Pill Switcher */}
            {isDesktopWeb ? (
              <View style={styles.tabSwitcher}>
                <TouchableOpacity
                  style={[styles.tabButton, desktopRightTab === 'queue' && styles.tabButtonActive]}
                  onPress={() => setDesktopRightTab('queue')}
                  activeOpacity={0.8}
                >
                  <ListMusic size={13} color={desktopRightTab === 'queue' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, desktopRightTab === 'queue' && styles.tabButtonTextActive]}>
                    Up Next ({upcomingQueueTracks.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabButton, desktopRightTab === 'similar' && styles.tabButtonActive]}
                  onPress={() => setDesktopRightTab('similar')}
                  activeOpacity={0.8}
                >
                  <Sparkles size={13} color={desktopRightTab === 'similar' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, desktopRightTab === 'similar' && styles.tabButtonTextActive]}>
                    Similar
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabButton, desktopRightTab === 'lyrics' && styles.tabButtonActive]}
                  onPress={() => setDesktopRightTab('lyrics')}
                  activeOpacity={0.8}
                >
                  <FileText size={13} color={desktopRightTab === 'lyrics' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, desktopRightTab === 'lyrics' && styles.tabButtonTextActive]}>
                    Lyrics
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.tabSwitcher}>
                <TouchableOpacity
                  style={[styles.tabButton, activeTab === 'song' && styles.tabButtonActive]}
                  onPress={() => setActiveTab('song')}
                  activeOpacity={0.8}
                >
                  <Music2 size={12} color={activeTab === 'song' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, activeTab === 'song' && styles.tabButtonTextActive]}>
                    Song
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabButton, activeTab === 'queue' && styles.tabButtonActive]}
                  onPress={() => setActiveTab('queue')}
                  activeOpacity={0.8}
                >
                  <ListMusic size={12} color={activeTab === 'queue' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, activeTab === 'queue' && styles.tabButtonTextActive]}>
                    Up Next
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabButton, activeTab === 'similar' && styles.tabButtonActive]}
                  onPress={() => setActiveTab('similar')}
                  activeOpacity={0.8}
                >
                  <Sparkles size={12} color={activeTab === 'similar' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, activeTab === 'similar' && styles.tabButtonTextActive]}>
                    Similar
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
                  onPress={() => setActiveTab('lyrics')}
                  activeOpacity={0.8}
                >
                  <FileText size={12} color={activeTab === 'lyrics' ? colors.textDark : colors.textSecondary} />
                  <Text style={[styles.tabButtonText, activeTab === 'lyrics' && styles.tabButtonTextActive]}>
                    Lyrics
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Right Top Actions (Sleep Timer indicator & Three dots) */}
            <View style={styles.headerRightActions}>
              {sleepTimerType && (
                <TouchableOpacity
                  style={styles.sleepActivePill}
                  onPress={() => handleOpenTrackModal(currentTrack)}
                >
                  <Moon size={14} color={colors.primary} />
                  {sleepTimerRemainingSeconds !== null && (
                    <Text style={styles.sleepActiveText}>
                      {Math.ceil(sleepTimerRemainingSeconds / 60)}m
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              {/* Screen Orientation Quick Toggle (mobile only) */}
              {!isDesktopWeb && (
                <TouchableOpacity
                  style={styles.headerButton}
                  onPress={async () => {
                    try {
                      Vibration.vibrate(20);
                    } catch { }
                    await toggleOrientation();
                  }}
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                >
                  <Smartphone
                    size={20}
                    color={isLandscape ? colors.primary : colors.textPrimary}
                    style={isLandscape ? { transform: [{ rotate: '90deg' }] } : undefined}
                  />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.headerButton}
                onPress={() => handleOpenTrackModal(currentTrack)}
                hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              >
                <MoreVertical size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* DESKTOP WEB: SPLIT THEATER VIEW (Artwork + Controls left, Queue/Similar/Lyrics right) */}
          {isDesktopWeb ? (
            <View style={styles.desktopTheaterContainer}>
              {/* Left Theater Pane: HD Artwork + Metadata + Scrubber + Playback Controls */}
              <View style={styles.desktopLeftPane}>
                <View style={[styles.artworkContainer, styles.desktopArtworkShadow, { width: artworkSize, height: artworkSize, marginTop: 0 }]}>
                  {artworkUri ? (
                    <Image
                      key={`main-dt-${trackId}-${artworkUri}`}
                      source={{ uri: artworkUri }}
                      style={[styles.artwork, cropHeroBars && { transform: [{ scale: 1.34 }] }]}
                      resizeMode="cover"
                      onError={() => {
                        setArtworkErrorLevel((prev: number) => Math.min(prev + 1, 5));
                      }}
                    />
                  ) : (
                    <LinearGradient
                      colors={['#1E2C22', '#111713', '#080A09']}
                      style={[styles.artwork, styles.artworkFallback]}
                    >
                      <Music2 size={56} color={colors.primary} />
                      <Text style={styles.artworkFallbackTitle} numberOfLines={1}>
                        {currentTrack.title}
                      </Text>
                      <Text style={styles.artworkFallbackArtist} numberOfLines={1}>
                        {currentTrack.artist || 'Doga Music'}
                      </Text>
                    </LinearGradient>
                  )}
                </View>

                <View style={[styles.metadataContainer, { marginTop: 22 }]}>
                  <View style={styles.trackInfo}>
                    <Text style={styles.title} numberOfLines={1}>
                      {currentTrack.title}
                    </Text>
                    <View style={styles.artistRow}>
                      <Text style={styles.artist} numberOfLines={1}>
                        {currentTrack.artist || 'Doga Pure Audio'}
                      </Text>
                      <View style={styles.qualityBadge}>
                        <Text style={styles.qualityText}>320K HQ</Text>
                      </View>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => toggleLike(trackId)}
                    style={styles.heartButton}
                    hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                  >
                    <Heart
                      size={24}
                      color={isLiked ? colors.primary : colors.textSecondary}
                      fill={isLiked ? colors.primary : 'transparent'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Scrubber */}
                <View style={[styles.sliderContainer, { marginTop: 14 }]}>
                  <Slider
                    style={styles.slider}
                    value={displayPosition}
                    minimumValue={0}
                    maximumValue={durationMs > 0 && !isNaN(durationMs) && isFinite(durationMs) ? durationMs : 1}
                    minimumTrackTintColor={colors.primary}
                    maximumTrackTintColor="rgba(255, 255, 255, 0.16)"
                    thumbTintColor={colors.textPrimary}
                    onSlidingStart={() => setIsDragging(true)}
                    onValueChange={(val) => {
                      setIsDragging(true);
                      setDragValue(val);
                    }}
                    onSlidingComplete={async (val) => {
                      if (isDragging) {
                        setIsDragging(false);
                        await seekTo(val);
                      }
                    }}
                  />
                  <View style={styles.timeRow}>
                    <Text style={styles.timeText}>{formatTime(displayPosition)}</Text>
                    <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
                  </View>
                </View>

                {/* Controls */}
                <View style={[styles.controlsContainer, { marginTop: 12 }]}>
                  <TouchableOpacity onPress={toggleShuffle} style={styles.extraControlBtn} delayPressIn={0}>
                    <Shuffle size={19} color={isShuffled ? colors.primary : colors.textMuted} />
                    {isShuffled && <View style={styles.activeDot} />}
                  </TouchableOpacity>

                  <TouchableOpacity onPress={previousTrack} style={styles.secondaryControl} delayPressIn={0}>
                    <SkipBack size={24} color={colors.textPrimary} />
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => seekBackward(10)} style={styles.secondaryControl} delayPressIn={0}>
                    <RotateCcw size={20} color={colors.textSecondary} />
                    <Text style={styles.seekSecondsText}>10</Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={togglePlayPause} style={styles.playButton} delayPressIn={0} activeOpacity={0.85}>
                    {isLoading ? (
                      <ActivityIndicator size="small" color={colors.textDark} />
                    ) : isPlaying ? (
                      <Pause size={30} color={colors.textDark} fill={colors.textDark} />
                    ) : (
                      <Play size={30} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 3 }} />
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => seekForward(10)} style={styles.secondaryControl} delayPressIn={0}>
                    <RotateCw size={20} color={colors.textSecondary} />
                    <Text style={styles.seekSecondsText}>10</Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={nextTrack} style={styles.secondaryControl} delayPressIn={0}>
                    <SkipForward size={24} color={colors.textPrimary} />
                  </TouchableOpacity>

                  <TouchableOpacity onPress={toggleRepeat} style={styles.extraControlBtn} delayPressIn={0}>
                    {repeatMode === 'one' ? (
                      <Repeat1 size={19} color={colors.primary} />
                    ) : (
                      <Repeat size={19} color={repeatMode === 'all' ? colors.primary : colors.textMuted} />
                    )}
                    {repeatMode !== 'off' && <View style={styles.activeDot} />}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Right Theater Pane: Live Queue / Similar / Lyrics Glassmorphic Card */}
              <View style={styles.desktopRightPane}>
                {desktopRightTab === 'queue'
                  ? renderQueuePanel()
                  : desktopRightTab === 'similar'
                    ? renderSimilarPanel()
                    : renderLyricsPanel()}
              </View>
            </View>
          ) : (
            /* MOBILE / NARROW VIEWPORT: PORTRAIT OR LANDSCAPE TABBED VIEW */
            <>
              {/* TAB 1: MAIN SONG PLAYER VIEW */}
              {activeTab === 'song' ? (
                isLandscape ? (
                  <View style={styles.landscapeSongContainer}>
                    {/* Left Column: Artwork + Song Metadata + Like */}
                    <View style={styles.landscapeLeftCol}>
                      <View style={[styles.artworkContainer, { width: artworkSize, height: artworkSize, marginTop: 0 }]}>
                        {artworkUri ? (
                          <Image
                            key={`main-ls-${trackId}-${artworkUri}`}
                            source={{ uri: artworkUri }}
                            style={[styles.artwork, cropHeroBars && { transform: [{ scale: 1.34 }] }]}
                            resizeMode="cover"
                            onError={() => {
                              setArtworkErrorLevel((prev: number) => Math.min(prev + 1, 4));
                            }}
                          />
                        ) : (
                          <LinearGradient
                            colors={['#1E2C22', '#111713', '#080A09']}
                            style={[styles.artwork, styles.artworkFallback]}
                          >
                            <Music2 size={48} color={colors.primary} />
                            <Text style={styles.artworkFallbackTitle} numberOfLines={1}>
                              {currentTrack.title}
                            </Text>
                            <Text style={styles.artworkFallbackArtist} numberOfLines={1}>
                              {currentTrack.artist || 'Doga Music'}
                            </Text>
                          </LinearGradient>
                        )}
                      </View>

                      <View style={styles.landscapeMetaBox}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.title} numberOfLines={1}>
                            {currentTrack.title}
                          </Text>
                          <View style={styles.artistRow}>
                            <Text style={styles.artist} numberOfLines={1}>
                              {currentTrack.artist || 'Doga Pure Audio'}
                            </Text>
                            <View style={styles.qualityBadge}>
                              <Text style={styles.qualityText}>320K HQ</Text>
                            </View>
                          </View>
                        </View>

                        <TouchableOpacity
                          onPress={() => toggleLike(trackId)}
                          style={styles.heartButton}
                          hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                        >
                          <Heart
                            size={24}
                            color={isLiked ? colors.primary : colors.textSecondary}
                            fill={isLiked ? colors.primary : 'transparent'}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Right Column: Scrubber + Controls + Extra Actions */}
                    <View style={styles.landscapeRightCol}>
                      {/* Scrubber / Slider */}
                      <View style={[styles.sliderContainer, { width: '100%', marginTop: 0 }]}>
                        <Slider
                          style={styles.slider}
                          value={displayPosition}
                          minimumValue={0}
                          maximumValue={durationMs > 0 && !isNaN(durationMs) && isFinite(durationMs) ? durationMs : 1}
                          minimumTrackTintColor={colors.primary}
                          maximumTrackTintColor="rgba(255, 255, 255, 0.16)"
                          thumbTintColor={colors.textPrimary}
                          onSlidingStart={() => setIsDragging(true)}
                          onValueChange={(val) => {
                            setIsDragging(true);
                            setDragValue(val);
                          }}
                          onSlidingComplete={async (val) => {
                            if (isDragging) {
                              setIsDragging(false);
                              await seekTo(val);
                            }
                          }}
                        />
                        <View style={styles.timeRow}>
                          <Text style={styles.timeText}>{formatTime(displayPosition)}</Text>
                          <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
                        </View>
                      </View>

                      {/* Main Playback Controls */}
                      <View style={[styles.controlsContainer, { marginTop: 12 }]}>
                        <TouchableOpacity onPress={previousTrack} style={styles.secondaryControl} delayPressIn={0}>
                          <SkipBack size={26} color={colors.textPrimary} />
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => seekBackward(10)} style={styles.secondaryControl} delayPressIn={0}>
                          <RotateCcw size={22} color={colors.textSecondary} />
                          <Text style={styles.seekSecondsText}>10</Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={togglePlayPause} style={styles.playButton} delayPressIn={0} activeOpacity={0.85}>
                          {isLoading ? (
                            <ActivityIndicator size="small" color={colors.textDark} />
                          ) : isPlaying ? (
                            <Pause size={32} color={colors.textDark} fill={colors.textDark} />
                          ) : (
                            <Play size={32} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 3 }} />
                          )}
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => seekForward(10)} style={styles.secondaryControl} delayPressIn={0}>
                          <RotateCw size={22} color={colors.textSecondary} />
                          <Text style={styles.seekSecondsText}>10</Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={nextTrack} style={styles.secondaryControl} delayPressIn={0}>
                          <SkipForward size={26} color={colors.textPrimary} />
                        </TouchableOpacity>
                      </View>

                      {/* Secondary Controls: Shuffle, Repeat, Up Next Pill */}
                      <View style={styles.landscapeExtraRow}>
                        <TouchableOpacity onPress={toggleShuffle} style={styles.extraControlBtn} delayPressIn={0}>
                          <Shuffle size={20} color={isShuffled ? colors.primary : colors.textMuted} />
                          {isShuffled && <View style={styles.activeDot} />}
                        </TouchableOpacity>

                        <TouchableOpacity onPress={toggleRepeat} style={styles.extraControlBtn} delayPressIn={0}>
                          {repeatMode === 'one' ? (
                            <Repeat1 size={20} color={colors.primary} />
                          ) : (
                            <Repeat size={20} color={repeatMode === 'all' ? colors.primary : colors.textMuted} />
                          )}
                          {repeatMode !== 'off' && <View style={styles.activeDot} />}
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.landscapeQueuePill}
                          onPress={() => setActiveTab('queue')}
                          activeOpacity={0.8}
                        >
                          <ListMusic size={16} color={colors.textDark} />
                          <Text style={styles.landscapeQueuePillText}>Up Next ({upcomingQueueTracks.length})</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ) : (
                  <ScrollView
                    scrollEnabled={scrollEnabled}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                  >
                    {/* Main Album Artwork */}
                    <View style={[styles.artworkContainer, { width: artworkSize, height: artworkSize }]}>
                      {artworkUri ? (
                        <Image
                          key={`main-${trackId}-${artworkUri}`}
                          source={{ uri: artworkUri }}
                          style={[styles.artwork, cropHeroBars && { transform: [{ scale: 1.34 }] }]}
                          resizeMode="cover"
                          onError={() => {
                            setArtworkErrorLevel((prev: number) => Math.min(prev + 1, 4));
                          }}
                        />
                      ) : (
                        <LinearGradient
                          colors={['#1E2C22', '#111713', '#080A09']}
                          style={[styles.artwork, styles.artworkFallback]}
                        >
                          <Music2 size={64} color={colors.primary} />
                          <Text style={styles.artworkFallbackTitle} numberOfLines={1}>
                            {currentTrack.title}
                          </Text>
                          <Text style={styles.artworkFallbackArtist} numberOfLines={1}>
                            {currentTrack.artist || 'Doga Music'}
                          </Text>
                        </LinearGradient>
                      )}
                    </View>

                    {/* Track Metadata & Direct Audio Badge */}
                    <View style={styles.metadataContainer}>
                      <View style={styles.trackInfo}>
                        <Text style={styles.title} numberOfLines={1}>
                          {currentTrack.title}
                        </Text>
                        <View style={styles.artistRow}>
                          <Text style={styles.artist} numberOfLines={1}>
                            {currentTrack.artist || 'Doga Pure Audio'}
                          </Text>
                          <View style={styles.qualityBadge}>
                            <Text style={styles.qualityText}>320K HQ</Text>
                          </View>
                        </View>
                      </View>

                      <TouchableOpacity
                        onPress={() => toggleLike(trackId)}
                        style={styles.heartButton}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <Heart
                          size={26}
                          color={isLiked ? colors.primary : colors.textSecondary}
                          fill={isLiked ? colors.primary : 'transparent'}
                        />
                      </TouchableOpacity>
                    </View>

                    {/* Scrubber / Slider with Real-time Seeking */}
                    <View style={styles.sliderContainer}>
                      <Slider
                        style={styles.slider}
                        value={displayPosition}
                        minimumValue={0}
                        maximumValue={durationMs > 0 && !isNaN(durationMs) && isFinite(durationMs) ? durationMs : 1}
                        minimumTrackTintColor={colors.primary}
                        maximumTrackTintColor="rgba(255, 255, 255, 0.16)"
                        thumbTintColor={colors.textPrimary}
                        onSlidingStart={() => setIsDragging(true)}
                        onValueChange={(val) => {
                          setIsDragging(true);
                          setDragValue(val);
                        }}
                        onSlidingComplete={async (val) => {
                          if (isDragging) {
                            setIsDragging(false);
                            await seekTo(val);
                          }
                        }}
                      />
                      <View style={styles.timeRow}>
                        <Text style={styles.timeText}>{formatTime(displayPosition)}</Text>
                        <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
                      </View>
                    </View>

                    {/* Playback Controls (|<<, -10s, Play/Pause, +10s, >>|) */}
                    <View style={styles.controlsContainer}>
                      {/* Previous Track */}
                      <TouchableOpacity
                        onPress={previousTrack}
                        style={styles.secondaryControl}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <SkipBack size={26} color={colors.textPrimary} />
                      </TouchableOpacity>

                      {/* 10s Backward */}
                      <TouchableOpacity
                        onPress={() => seekBackward(10)}
                        style={styles.secondaryControl}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <RotateCcw size={22} color={colors.textSecondary} />
                        <Text style={styles.seekSecondsText}>10</Text>
                      </TouchableOpacity>

                      {/* Main Play / Pause Button */}
                      <TouchableOpacity
                        onPress={togglePlayPause}
                        style={styles.playButton}
                        delayPressIn={0}
                        activeOpacity={0.85}
                      >
                        {isLoading ? (
                          <ActivityIndicator size="small" color={colors.textDark} />
                        ) : isPlaying ? (
                          <Pause size={32} color={colors.textDark} fill={colors.textDark} />
                        ) : (
                          <Play size={32} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 3 }} />
                        )}
                      </TouchableOpacity>

                      {/* 10s Forward */}
                      <TouchableOpacity
                        onPress={() => seekForward(10)}
                        style={styles.secondaryControl}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <RotateCw size={22} color={colors.textSecondary} />
                        <Text style={styles.seekSecondsText}>10</Text>
                      </TouchableOpacity>

                      {/* Next Track */}
                      <TouchableOpacity
                        onPress={nextTrack}
                        style={styles.secondaryControl}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <SkipForward size={26} color={colors.textPrimary} />
                      </TouchableOpacity>
                    </View>

                    {/* Shuffle & Repeat Toggles */}
                    <View style={styles.extraControlsContainer}>
                      <TouchableOpacity
                        onPress={toggleShuffle}
                        style={styles.extraControlBtn}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        <Shuffle size={20} color={isShuffled ? colors.primary : colors.textMuted} />
                        {isShuffled && <View style={styles.activeDot} />}
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={toggleRepeat}
                        style={styles.extraControlBtn}
                        delayPressIn={0}
                        hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                      >
                        {repeatMode === 'one' ? (
                          <Repeat1 size={20} color={colors.primary} />
                        ) : (
                          <Repeat size={20} color={repeatMode === 'all' ? colors.primary : colors.textMuted} />
                        )}
                        {repeatMode !== 'off' && <View style={styles.activeDot} />}
                      </TouchableOpacity>
                    </View>

                    {/* Bottom Section: Up Next Peek Bar to Open Queue */}
                    <TouchableOpacity
                      style={styles.bottomQueueBar}
                      activeOpacity={0.85}
                      onPress={() => setActiveTab('queue')}
                    >
                      <View style={styles.bottomQueueBarLeft}>
                        <View style={styles.bottomQueueIconBox}>
                          <ListMusic size={20} color={colors.primary} />
                        </View>
                        <View style={styles.bottomQueueBarInfo}>
                          <Text style={styles.bottomQueueBarTitle} numberOfLines={1}>
                            {upcomingQueueTracks.length > 0
                              ? `Up Next: ${upcomingQueueTracks[0].title}`
                              : 'Up Next: End of playlist'}
                          </Text>
                          <Text style={styles.bottomQueueBarSubtitle}>
                            {upcomingQueueTracks.length > 0
                              ? `${upcomingQueueTracks.length} upcoming tracks • Tap to view queue`
                              : 'Tap to view full queue'}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.bottomQueueBarChevron}>
                        <ChevronUp size={20} color={colors.primary} />
                      </View>
                    </TouchableOpacity>
                  </ScrollView>
                )
              ) : activeTab === 'queue' ? (
                renderQueuePanel()
              ) : activeTab === 'similar' ? (
                renderSimilarPanel()
              ) : (
                renderLyricsPanel()
              )}
            </>
          )}
        </SafeAreaView>

        {/* Track Action & Sleep Timer Modal inside FullScreenPlayer */}
        <TrackActionModal
          visible={isTrackModalVisible}
          track={selectedTrack}
          playlistId={modalPlaylistId}
          onClose={closeTrackModal}
          onTrackRemovedFromPlaylist={onTrackRemoved}
        />
      </LinearGradient>
    </Modal>
  );
};

const styles = StyleSheet.create({
  gradientContainer: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    minHeight: 0,
  },
  panelScroll: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 10,
    paddingBottom: 10,
  },
  headerButton: {
    padding: 6,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sleepActivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryMuted,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  sleepActiveText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: radii.full,
    padding: 2.5,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.full,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabButtonText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  tabButtonTextActive: {
    color: colors.textDark,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 50,
    alignItems: 'center',
  },
  artworkContainer: {
    marginTop: 14,
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  artworkFallback: {
    backgroundColor: '#1E2620',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  artworkFallbackTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
    textAlign: 'center',
  },
  artworkFallbackArtist: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
  metadataContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 24,
    paddingHorizontal: 4,
  },
  trackInfo: {
    flex: 1,
    marginRight: 16,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  qualityBadge: {
    backgroundColor: 'rgba(25, 198, 106, 0.14)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  qualityText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heartButton: {
    padding: 6,
  },
  sliderContainer: {
    width: '100%',
    marginTop: 22,
  },
  slider: {
    width: '100%',
    height: 40,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: -8,
  },
  timeText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  controlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 18,
    paddingHorizontal: 8,
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  secondaryControl: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    position: 'relative',
  },
  seekSecondsText: {
    position: 'absolute',
    fontSize: 8.5,
    fontWeight: '800',
    color: colors.textSecondary,
    top: 13,
  },
  extraControlsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 20,
    paddingHorizontal: 24,
  },
  extraControlBtn: {
    padding: 8,
    position: 'relative',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
    alignSelf: 'center',
    position: 'absolute',
    bottom: 2,
  },
  // Bottom Up Next Peek Bar in Song View
  bottomQueueBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    backgroundColor: '#141A16',
    borderRadius: radii.xl,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 26,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.25)',
  },
  bottomQueueBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
    gap: 12,
  },
  bottomQueueIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(25, 198, 106, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomQueueBarInfo: {
    flex: 1,
  },
  bottomQueueBarTitle: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  bottomQueueBarSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  bottomQueueBarChevron: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  queueTopTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  queueMainTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  queueBadgeCount: {
    backgroundColor: 'rgba(25, 198, 106, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  queueBadgeCountText: {
    color: colors.primary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  clearQueueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  clearQueueText: {
    color: colors.error || '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  queueSectionHeader: {
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  queueSectionTitle: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    marginVertical: 2,
    height: 64,
  },
  queueMainPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  queueRowActive: {
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.35)',
  },
  queueIndexWrapper: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  queueIndexText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  queueIndexTextActive: {
    color: colors.primary,
  },
  queueThumbWrapper: {
    position: 'relative',
    width: 46,
    height: 46,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  queueThumb: {
    width: '100%',
    height: '100%',
  },
  queueThumbFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbDurationBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2.5,
  },
  thumbDurationText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '700',
  },
  queueActiveOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 9, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 6,
  },
  queueTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  queueTitleActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  queueArtist: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  queueDuration: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
    marginRight: 4,
  },
  queueDragHandle: {
    width: 44,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
    paddingHorizontal: 4,
  },
  queueMoreBtn: {
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  queueDragBar: {
    width: 18,
    height: 2.2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 1.5,
    marginVertical: 2,
  },
  queueDragBarActive: {
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 4,
    elevation: 4,
  },
  queueRowDragging: {
    backgroundColor: '#1E2420',
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(25, 198, 106, 0.45)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.85,
    shadowRadius: 18,
    elevation: 30,
    zIndex: 99999,
  },
  queueRowDropTarget: {
    borderTopWidth: 2.5,
    borderTopColor: colors.primary,
    backgroundColor: 'rgba(25, 198, 106, 0.08)',
  },
  queueLoadingBox: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  queueLoadingText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  queueEmptyCard: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  queueEmptyText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 8,
  },
  switchSimilarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryMuted,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.full,
  },
  switchSimilarBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  // Full Queue Scroll View
  fullQueueScrollContent: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    paddingBottom: 60,
  },
  topQueueSegmentRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: radii.full,
    padding: 3,
    marginBottom: 16,
    alignSelf: 'center',
  },
  topSegmentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: radii.full,
  },
  topSegmentPillActive: {
    backgroundColor: colors.primary,
  },
  topSegmentPillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  topSegmentPillTextActive: {
    color: colors.textDark,
  },
  queueGroupHeader: {
    marginTop: 18,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  queueGroupHeaderWithAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  queueGroupTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  viewAllText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  // Similar Screen Header Banner
  similarBannerCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(25, 198, 106, 0.25)',
  },
  similarBannerInfo: {
    marginBottom: 14,
  },
  similarBannerTag: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  similarBannerTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 3,
  },
  similarBannerSub: {
    color: colors.textSecondary,
    fontSize: 12.5,
  },
  similarBannerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  startMixBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radii.full,
  },
  startMixBtnText: {
    color: colors.textDark,
    fontSize: 13,
    fontWeight: '800',
  },
  addAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radii.full,
  },
  addAllBtnText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  // Full Lyrics View
  lyricsScrollContent: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    alignItems: 'center',
  },
  lyricsTrackTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  lyricsTrackArtist: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  lyricsTextBox: {
    width: '100%',
    paddingBottom: 40,
  },
  lyricsMainText: {
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 34,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Landscape Mode 2-Column Responsive Layout
  landscapeSongContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingBottom: 16,
    paddingTop: 6,
  },
  landscapeLeftCol: {
    width: '45%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  landscapeMetaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 8,
    paddingHorizontal: 4,
  },
  landscapeRightCol: {
    width: '52%',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  landscapeExtraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 8,
  },
  landscapeQueuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  landscapeQueuePillText: {
    color: colors.textDark,
    fontSize: 12,
    fontWeight: '700',
  },
  // Desktop Split Theater Styles
  desktopTheaterContainer: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    maxWidth: 1320,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 32,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 32,
  },
  desktopLeftPane: {
    width: '42%',
    maxWidth: 460,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  desktopArtworkShadow: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#1DB954',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
  },
  desktopRightPane: {
    flex: 1,
    minHeight: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  centeredWebContainer: {
    maxWidth: 820,
    width: '100%',
    alignSelf: 'center',
  },
});
