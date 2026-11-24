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
  Vibration,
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
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';
import { useModalStore } from '../store/modalStore';

const { width, height } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(width - 64, height < 750 ? 270 : 320);

type PlayerTab = 'song' | 'queue' | 'similar' | 'lyrics';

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

const QueueTrackRow: React.FC<QueueTrackRowProps> = React.memo(({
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
  const [imgErr, setImgErr] = useState(false);
  const tId = getTrackIdentifier(track);
  
  // Smooth displacement spring animation when another item is dragged over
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
      Animated.spring(shiftAnim, {
        toValue: 0,
        tension: 140,
        friction: 14,
        useNativeDriver: true,
      }).start();
      return;
    }

    const ITEM_HEIGHT = 60; // 58px row + 2px margin
    let targetOffset = 0;

    if (draggingQueueIdx > dragTargetIdx) {
      // Dragging UPWARDS: items between dragTargetIdx and draggingQueueIdx slide DOWN
      if (itemIndex >= dragTargetIdx && itemIndex < draggingQueueIdx) {
        targetOffset = ITEM_HEIGHT;
      }
    } else if (draggingQueueIdx < dragTargetIdx) {
      // Dragging DOWNWARDS: items between draggingQueueIdx and dragTargetIdx slide UP
      if (itemIndex <= dragTargetIdx && itemIndex > draggingQueueIdx) {
        targetOffset = -ITEM_HEIGHT;
      }
    }

    Animated.spring(shiftAnim, {
      toValue: targetOffset,
      tension: 140,
      friction: 14,
      useNativeDriver: true,
    }).start();
  }, [draggingQueueIdx, dragTargetIdx, itemIndex, isDragging, shiftAnim]);

  // Use locally cached artwork for offline support
  const localArtwork = DownloadService.getLocalArtworkUri(tId);
  const fallback = tId ? `https://i.ytimg.com/vi/${tId}/mqdefault.jpg` : null;
  const uri = localArtwork || (imgErr && fallback ? fallback : (track.thumbnailUrl || fallback));

  return (
    <AnimatedQueueTouchable
      style={[
        styles.queueRow,
        isActive && styles.queueRowActive,
        !isDragging && { transform: [{ translateY: shiftAnim }] },
        isDragging && styles.queueRowDragging,
        animatedStyle,
      ]}
      activeOpacity={0.75}
      delayPressIn={0}
      onPress={onPress}
    >
      {/* YouTube-style drag handle */}
      {canReorder && (
        <View
          {...(dragHandlers || {})}
          style={styles.queueDragHandle}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
        >
          <View style={[styles.queueDragBar, isDragging && styles.queueDragBarActive]} />
          <View style={[styles.queueDragBar, isDragging && styles.queueDragBarActive]} />
        </View>
      )}

      {typeof index === 'number' && (
        <View style={styles.queueIndexWrapper}>
          <Text style={[styles.queueIndexText, isActive && styles.queueIndexTextActive]}>
            {index}
          </Text>
        </View>
      )}

      <View style={styles.queueThumbWrapper}>
        {uri ? (
          <Image source={{ uri }} style={styles.queueThumb} onError={() => setImgErr(true)} />
        ) : (
          <View style={styles.queueThumbFallback}>
            <Music2 size={16} color={colors.textMuted} />
          </View>
        )}
        {isActive && (
          <View style={styles.queueActiveOverlay}>
            <Volume2 size={14} color={colors.primary} />
          </View>
        )}
      </View>
      <View style={styles.queueInfo}>
        <Text style={[styles.queueTitle, isActive && styles.queueTitleActive]} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={styles.queueArtist} numberOfLines={1}>
          {track.artist || 'Doga Pure Audio'}
        </Text>
      </View>
      <Text style={styles.queueDuration}>
        {track.durationFormatted || (track.duration ? `${Math.floor(track.duration / 60)}:${(track.duration % 60).toString().padStart(2, '0')}` : '')}
      </Text>

      {onMorePress && (
        <TouchableOpacity
          style={styles.queueMoreBtn}
          onPress={onMorePress}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <MoreVertical size={16} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    </AnimatedQueueTouchable>
  );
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

  const [activeTab, setActiveTab] = useState<PlayerTab>('song');
  const [inlineQueueTab, setInlineQueueTab] = useState<'up_next' | 'similar'>('up_next');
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

  const getArtworkUri = (): string | null => {
    if (!currentTrack) return null;
    const local = DownloadService.getLocalArtworkUri(trackId);
    if (local && artworkErrorLevel === 0) return local;

    const rawRemote = currentTrack.thumbnailUrl;
    if (artworkErrorLevel === 0 && rawRemote) {
      return rawRemote;
    }
    // Level 1: try guaranteed hqdefault if rawRemote failed
    if (artworkErrorLevel <= 1 && trackId) {
      return `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`;
    }
    // Level 2: try mqdefault
    if (trackId) {
      return `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg`;
    }
    return rawRemote || null;
  };

  const artworkUri = getArtworkUri();

  // Fetch lyrics when lyrics tab is selected
  useEffect(() => {
    if (trackId && activeTab === 'lyrics') {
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
  }, [trackId, activeTab]);

  // Fetch related / recommended tracks like YouTube Music auto-mix
  useEffect(() => {
    if (trackId) {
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
  }, [trackId]);

  // Calculate upcoming playlist queue items
  const curIdx = currentIndex >= 0 ? currentIndex : queue.findIndex((t) => {
    return getTrackIdentifier(t) === trackId;
  });
  const upcomingQueueTracks = curIdx >= 0 ? queue.slice(curIdx + 1) : [];

  const [draggingQueueIdx, setDraggingQueueIdx] = useState<number | null>(null);
  const [dragTargetIdx, setDragTargetIdx] = useState<number | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const dragStartQueueIdxRef = useRef<number | null>(null);
  const currentHoverQueueIdxRef = useRef<number | null>(null);
  const initialQueueRef = useRef<TrackData[]>([]);
  const upcomingQueueRef = useRef<TrackData[]>(upcomingQueueTracks);
  upcomingQueueRef.current = upcomingQueueTracks;
  const dragTranslateY = useRef(new Animated.Value(0)).current;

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
          } catch {}
          setFullScreen(false);
        }
      },
    });
  }, [setFullScreen]);

  const getQueueDragHandlers = useCallback((idx: number) => {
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
        dragStartQueueIdxRef.current = idx;
        currentHoverQueueIdxRef.current = idx;
        initialQueueRef.current = [...upcomingQueueRef.current];
        dragTranslateY.setValue(0);
        setDraggingQueueIdx(idx);
        setDragTargetIdx(idx);
      },
      onPanResponderMove: (_, gesture) => {
        const fromIdx = dragStartQueueIdxRef.current;
        if (fromIdx === null || initialQueueRef.current.length === 0) return;

        dragTranslateY.setValue(gesture.dy);
        const ITEM_HEIGHT = 60;
        const slotOffset = Math.round(gesture.dy / ITEM_HEIGHT);
        const maxIdx = initialQueueRef.current.length - 1;
        const targetIdx = Math.max(0, Math.min(maxIdx, fromIdx + slotOffset));

        if (targetIdx !== currentHoverQueueIdxRef.current) {
          currentHoverQueueIdxRef.current = targetIdx;
          setDragTargetIdx(targetIdx);
          try {
            Vibration.vibrate(15);
          } catch {}
        }
      },
      onPanResponderRelease: () => {
        const fromIdx = dragStartQueueIdxRef.current;
        const toIdx = currentHoverQueueIdxRef.current;
        dragStartQueueIdxRef.current = null;
        setDraggingQueueIdx(null);
        setDragTargetIdx(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);
        if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
          try {
            Vibration.vibrate(25);
          } catch {}
          usePlayerStore.getState().reorderUpcomingTrackRange(fromIdx, toIdx);
        }
      },
      onPanResponderTerminate: () => {
        dragStartQueueIdxRef.current = null;
        setDraggingQueueIdx(null);
        setDragTargetIdx(null);
        setScrollEnabled(true);
        dragTranslateY.setValue(0);
      },
    }).panHandlers;
  }, [dragTranslateY]);

  const handleOpenTrackModal = (trackToManage: TrackData) => {
    useModalStore.getState().openTrackModal(trackToManage);
  };

  const handleAddAllSimilarToQueue = () => {
    relatedTracks.forEach((t) => addToQueue(t));
    setActiveTab('queue');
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

            {/* Segmented Pill Switcher: Song | Up Next | Similar | Lyrics */}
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

              <TouchableOpacity
                style={styles.headerButton}
                onPress={() => handleOpenTrackModal(currentTrack)}
                hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              >
                <MoreVertical size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* TAB 1: MAIN SONG PLAYER VIEW */}
          {activeTab === 'song' ? (
            <ScrollView
              scrollEnabled={scrollEnabled}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Main Album Artwork (ambient glow background + contain to never crop heads/faces) */}
              <View style={styles.artworkContainer}>
                {artworkUri ? (
                  <>
                    <Image
                      key={`ambient-${trackId}`}
                      source={{ uri: artworkUri }}
                      style={[StyleSheet.absoluteFillObject, { opacity: 0.35 }]}
                      blurRadius={30}
                    />
                    <Image
                      key={`main-${trackId}-${artworkErrorLevel}`}
                      source={{ uri: artworkUri }}
                      style={styles.artwork}
                      resizeMode="contain"
                      onError={() => {
                        setArtworkErrorLevel((prev: number) => prev + 1);
                      }}
                    />
                  </>
                ) : (
                  <View style={[styles.artwork, styles.artworkFallback]}>
                    <Music2 size={68} color={colors.textSecondary} />
                  </View>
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

              {/* YouTube Music Up Next & Similar Section (Inline) */}
              <View style={styles.queueContainer}>
                {/* Segment Filter: Up Next vs Similar */}
                <View style={styles.queueHeaderRow}>
                  <View style={styles.inlineTabPills}>
                    <TouchableOpacity
                      style={[
                        styles.inlineTabPill,
                        inlineQueueTab === 'up_next' && styles.inlineTabPillActive,
                      ]}
                      onPress={() => setInlineQueueTab('up_next')}
                    >
                      <ListMusic size={14} color={inlineQueueTab === 'up_next' ? colors.textDark : colors.textSecondary} />
                      <Text style={[styles.inlineTabPillText, inlineQueueTab === 'up_next' && styles.inlineTabPillTextActive]}>
                        Up Next {upcomingQueueTracks.length > 0 ? `(${upcomingQueueTracks.length})` : ''}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.inlineTabPill,
                        inlineQueueTab === 'similar' && styles.inlineTabPillActive,
                      ]}
                      onPress={() => setInlineQueueTab('similar')}
                    >
                      <Sparkles size={14} color={inlineQueueTab === 'similar' ? colors.textDark : colors.textSecondary} />
                      <Text style={[styles.inlineTabPillText, inlineQueueTab === 'similar' && styles.inlineTabPillTextActive]}>
                        Similar {relatedTracks.length > 0 ? `(${relatedTracks.length})` : ''}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={styles.queueFullButton}
                    onPress={() => setActiveTab(inlineQueueTab === 'similar' ? 'similar' : 'queue')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={styles.queueFullButtonText}>Full View</Text>
                  </TouchableOpacity>
                </View>

                {inlineQueueTab === 'up_next' ? (
                  <>
                    {upcomingQueueTracks.length > 0 ? (
                      upcomingQueueTracks.slice(0, 4).map((t, idx) => (
                        <QueueTrackRow
                          key={getTrackIdentifier(t) || idx}
                          index={idx + 1}
                          itemIndex={idx}
                          track={t}
                          onPress={() => playTrack(t, queue)}
                          onMorePress={() => handleOpenTrackModal(t)}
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
                        <Text style={styles.queueEmptyText}>End of playlist. Auto-mix will continue playing.</Text>
                        <TouchableOpacity
                          style={styles.switchSimilarBtn}
                          onPress={() => setInlineQueueTab('similar')}
                        >
                          <Sparkles size={14} color={colors.primary} />
                          <Text style={styles.switchSimilarBtnText}>View Similar Recommendations</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </>
                ) : (
                  <>
                    {relatedTracks.slice(0, 4).map((t, idx) => (
                      <QueueTrackRow
                        key={`inline-rel-${getTrackIdentifier(t) || idx}`}
                        track={t}
                        onPress={() => playTrack(t, [...queue, ...relatedTracks])}
                        onMorePress={() => handleOpenTrackModal(t)}
                      />
                    ))}

                    {loadingRelated && relatedTracks.length === 0 && (
                      <View style={styles.queueLoadingBox}>
                        <ActivityIndicator size="small" color={colors.primary} />
                        <Text style={styles.queueLoadingText}>Discovering similar songs...</Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            </ScrollView>
          ) : activeTab === 'queue' ? (
            /* TAB 2: FULL SCREEN UP NEXT QUEUE (YouTube Music Layout) */
            <ScrollView
              scrollEnabled={scrollEnabled}
              contentContainerStyle={styles.fullQueueScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Top View Selector: Up Next | Similar */}
              <View style={styles.topQueueSegmentRow}>
                <TouchableOpacity
                  style={[styles.topSegmentPill, styles.topSegmentPillActive]}
                  onPress={() => setActiveTab('queue')}
                >
                  <ListMusic size={15} color={colors.textDark} />
                  <Text style={[styles.topSegmentPillText, styles.topSegmentPillTextActive]}>
                    Up Next ({upcomingQueueTracks.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.topSegmentPill}
                  onPress={() => setActiveTab('similar')}
                >
                  <Sparkles size={15} color={colors.textSecondary} />
                  <Text style={styles.topSegmentPillText}>
                    Similar ({relatedTracks.length})
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Now Playing Section */}
              <View style={styles.queueGroupHeader}>
                <Text style={styles.queueGroupTitle}>Now Playing</Text>
              </View>
              <QueueTrackRow
                track={currentTrack}
                isActive={true}
                onPress={() => {}}
                onMorePress={() => handleOpenTrackModal(currentTrack)}
              />

              {/* Up Next in Current Playlist / Queue */}
              <View style={styles.queueGroupHeader}>
                <Text style={styles.queueGroupTitle}>
                  {upcomingQueueTracks.length > 0
                    ? `Playing Next (${upcomingQueueTracks.length})`
                    : 'Up Next'}
                </Text>
              </View>

              {upcomingQueueTracks.length > 0 ? (
                upcomingQueueTracks.map((t, idx) => (
                  <QueueTrackRow
                    key={getTrackIdentifier(t) || idx}
                    index={idx + 1}
                    itemIndex={idx}
                    track={t}
                    onPress={() => playTrack(t, queue)}
                    onMorePress={() => handleOpenTrackModal(t)}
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
                    <TouchableOpacity onPress={() => setActiveTab('similar')}>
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
          ) : activeTab === 'similar' ? (
            /* TAB 3: FULL SCREEN SIMILAR & AUTO-MIX (YouTube Music Layout) */
            <ScrollView
              contentContainerStyle={styles.fullQueueScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Top View Selector: Up Next | Similar */}
              <View style={styles.topQueueSegmentRow}>
                <TouchableOpacity
                  style={styles.topSegmentPill}
                  onPress={() => setActiveTab('queue')}
                >
                  <ListMusic size={15} color={colors.textSecondary} />
                  <Text style={styles.topSegmentPillText}>
                    Up Next ({upcomingQueueTracks.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.topSegmentPill, styles.topSegmentPillActive]}
                  onPress={() => setActiveTab('similar')}
                >
                  <Sparkles size={15} color={colors.textDark} />
                  <Text style={[styles.topSegmentPillText, styles.topSegmentPillTextActive]}>
                    Similar ({relatedTracks.length})
                  </Text>
                </TouchableOpacity>
              </View>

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
          ) : (
            /* TAB 4: FULL LYRICS VIEW */
            <ScrollView
              contentContainerStyle={styles.lyricsScrollContent}
              showsVerticalScrollIndicator={false}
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
          )}
        </SafeAreaView>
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
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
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
  // Up Next / Similar Inline Section Styles
  queueContainer: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderRadius: radii.xl,
    padding: 16,
    marginTop: 26,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  queueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  inlineTabPills: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: radii.full,
    padding: 2.5,
    gap: 2,
  },
  inlineTabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.full,
  },
  inlineTabPillActive: {
    backgroundColor: colors.primary,
  },
  inlineTabPillText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineTabPillTextActive: {
    color: colors.textDark,
  },
  queueFullButton: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.full,
    backgroundColor: colors.primaryMuted,
  },
  queueFullButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    marginTop: 2,
  },
  queueRowActive: {
    backgroundColor: colors.primaryMuted,
  },
  queueIndexWrapper: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  queueIndexText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  queueIndexTextActive: {
    color: colors.primary,
  },
  queueThumbWrapper: {
    position: 'relative',
    width: 42,
    height: 42,
    borderRadius: radii.sm,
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
  queueActiveOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 9, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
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
    width: 34,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    paddingHorizontal: 4,
  },
  queueDragBar: {
    width: 17,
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
    backgroundColor: '#19221C',
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: 'rgba(25, 198, 106, 0.8)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.7,
    shadowRadius: 14,
    elevation: 20,
    zIndex: 9999,
  },
  queueRowDropTarget: {
    borderTopWidth: 2.5,
    borderTopColor: colors.primary,
    backgroundColor: 'rgba(25, 198, 106, 0.08)',
  },
  queueMoreBtn: {
    padding: 6,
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
});
