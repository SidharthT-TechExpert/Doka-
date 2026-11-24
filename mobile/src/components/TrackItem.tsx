import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Animated, Easing } from 'react-native';
import { TrackData, MusicApi } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { useModalStore } from '../store/modalStore';
import { DownloadService } from '../services/downloadService';
import { MoreVertical, Heart, Volume2, ArrowDownToLine, CheckCircle2, Music } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

const ITEM_ROW_HEIGHT = 68; // 64px row + 4px vertical margin

const getTrackShiftOffset = (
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
    if (idx > draggingIdx && idx <= hoverIdx) return -ITEM_ROW_HEIGHT;
  } else if (draggingIdx > hoverIdx) {
    if (idx >= hoverIdx && idx < draggingIdx) return ITEM_ROW_HEIGHT;
  }
  return 0;
};

interface TrackItemProps {
  track: TrackData;
  index?: number;
  queue?: TrackData[];
  playlistId?: string;
  onTrackRemoved?: (trackId: string) => void;
  isReordering?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  dragHandlers?: any;
  style?: any;
  draggingIndex?: number | null;
  hoverIndex?: number | null;
}

const TrackItemComponent: React.FC<TrackItemProps> = ({
  track,
  index,
  queue,
  playlistId,
  onTrackRemoved,
  isReordering = false,
  isDragging = false,
  isDropTarget = false,
  dragHandlers,
  style,
  draggingIndex = null,
  hoverIndex = null,
}) => {
  const trackId = track.youtubeId || (track as any).id || (track as any)._id || '';

  // Silky smooth displacement animation with native cubic easing (matches YouTube Music)
  const shiftAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (
      draggingIndex === null ||
      draggingIndex === undefined ||
      hoverIndex === null ||
      hoverIndex === undefined ||
      index === undefined ||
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

    const targetOffset = getTrackShiftOffset(index, draggingIndex, hoverIndex);

    Animated.timing(shiftAnim, {
      toValue: targetOffset,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [draggingIndex, hoverIndex, index, isDragging, shiftAnim]);

  // Highly targeted selective subscriptions (non-current items NEVER re-render on playback tick)
  const isCurrent = usePlayerStore((s) => {
    const curId = s.currentTrack ? (s.currentTrack.youtubeId || (s.currentTrack as any).id || (s.currentTrack as any)._id) : null;
    return curId === trackId;
  });
  const isCurrentPlaying = usePlayerStore((s) => isCurrent && s.isPlaying);
  const isCurrentLoading = usePlayerStore((s) => isCurrent && s.isLoading);
  const isLiked = usePlayerStore((s) => s.likedTrackIds.includes(trackId));

  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleLike = usePlayerStore((s) => s.toggleLike);

  const [isDownloaded, setIsDownloaded] = useState(() => DownloadService.isDownloaded(trackId));
  const [isDownloading, setIsDownloading] = useState(false);
  const [imageErrorLevel, setImageErrorLevel] = useState(0);
  const [cleanTitle, setCleanTitle] = useState(track.title);

  useEffect(() => {
    setImageErrorLevel(0);
  }, [trackId]);

  useEffect(() => {
    if (track.title?.startsWith('Track ') && trackId) {
      MusicApi.getTrack(trackId).then((data) => {
        if (data?.title && !data.title.startsWith('Track ')) {
          setCleanTitle(data.title);
          track.title = data.title;
          if (data.artist) track.artist = data.artist;
        }
      }).catch(() => {});
    } else {
      setCleanTitle(track.title);
    }
  }, [track.title, trackId]);

  const optimizeThumbnailUrl = (url?: string): string | undefined => {
    if (!url) return undefined;
    if (url.includes('googleusercontent.com') && url.includes('=w1200')) {
      return url.replace('=w1200-h1200', '=w180-h180');
    }
    return url;
  };

  const localArtworkUri = isDownloaded ? DownloadService.getLocalArtworkUri(trackId) : null;
  const optimizedRemote = optimizeThumbnailUrl(track.thumbnailUrl);

  const getImageSource = () => {
    if (localArtworkUri && imageErrorLevel === 0) {
      return { uri: localArtworkUri };
    }
    if (imageErrorLevel === 0 && optimizedRemote) {
      return { uri: optimizedRemote };
    }
    if (imageErrorLevel <= 1 && trackId) {
      return { uri: `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg` };
    }
    if (trackId) {
      return { uri: `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg` };
    }
    return null;
  };

  const imageSource = getImageSource();

  useEffect(() => {
    setIsDownloaded(DownloadService.isDownloaded(trackId));
    const unsubscribe = DownloadService.subscribe(() => {
      setIsDownloaded(DownloadService.isDownloaded(trackId));
    });
    return unsubscribe;
  }, [trackId]);

  const handleToggleDownload = useCallback(async () => {
    if (isDownloading) return;
    if (isDownloaded) {
      await DownloadService.removeDownloadedTrack(trackId);
      setIsDownloaded(false);
    } else {
      setIsDownloading(true);
      const res = await DownloadService.downloadTrack(track);
      setIsDownloading(false);
      setIsDownloaded(!!res);
    }
  }, [isDownloading, isDownloaded, trackId, track]);

  const handleItemPress = useCallback(() => {
    if (isCurrent) {
      if (isCurrentLoading) return;
      togglePlayPause();
      return;
    }
    playTrack(track, queue);
  }, [isCurrent, isCurrentLoading, togglePlayPause, playTrack, track, queue]);

  const handleMorePress = useCallback(() => {
    useModalStore.getState().openTrackModal(track, playlistId, onTrackRemoved);
  }, [track, playlistId, onTrackRemoved]);

  return (
    <Animated.View
      style={[
        styles.container,
        isCurrent && styles.activeContainer,
        !isDragging && { transform: [{ translateY: shiftAnim }] },
        isDragging && styles.containerDragging,
        style,
      ]}
    >
      {/* Active Track Left Indicator Bar */}
      {isCurrent && <View style={styles.activeBar} />}

      {/* YouTube-style Drag Handle (on left edge) */}
      {isReordering && (
        <View
          {...(dragHandlers || {})}
          style={styles.dragHandleWrapper}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
        >
          <View style={[styles.dragBar, isDragging && styles.dragBarActive]} />
          <View style={[styles.dragBar, isDragging && styles.dragBarActive]} />
        </View>
      )}

      {/* Primary Track Content Pressable (Plays/Toggles Track) */}
      <TouchableOpacity
        style={styles.contentPressable}
        activeOpacity={0.7}
        delayPressIn={0}
        onPress={handleItemPress}
      >
        {/* Album Artwork or Index */}
        <View style={styles.artworkWrapper}>
          {imageSource ? (
            <Image
              source={imageSource}
              style={styles.thumbnail}
              onError={() => setImageErrorLevel((prev: number) => prev + 1)}
            />
          ) : typeof index === 'number' ? (
            <View style={styles.indexBox}>
              <Text style={[styles.indexText, isCurrent && styles.activeText]}>
                {index + 1}
              </Text>
            </View>
          ) : (
            <View style={styles.fallbackBox}>
              <Music size={20} color={colors.textMuted} />
            </View>
          )}

          {/* YouTube style duration overlay on thumbnail */}
          {track.durationFormatted ? (
            <View style={styles.thumbDurationBadge}>
              <Text style={styles.thumbDurationText}>{track.durationFormatted}</Text>
            </View>
          ) : null}

          {/* Live Audio Waves / Playing Overlay */}
          {isCurrent && (
            <View style={styles.playingOverlay}>
              {isCurrentLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : isCurrentPlaying ? (
                <Volume2 size={16} color={colors.primary} strokeWidth={2.8} />
              ) : null}
            </View>
          )}
        </View>

        {/* Track Metadata Info */}
        <View style={styles.infoContainer}>
          <Text
            style={[styles.title, isCurrent && styles.activeTitle]}
            numberOfLines={1}
          >
            {cleanTitle}
          </Text>
          <View style={styles.metaRow}>
            {isDownloaded && (
              <View style={styles.offlineBadge}>
                <CheckCircle2 size={10} color={colors.primary} />
                <Text style={styles.offlineBadgeText}>Offline</Text>
              </View>
            )}
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist || 'Unknown Artist'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* Actions: Streamlined YouTube Music style 3-dot More button */}
      <TouchableOpacity
        style={styles.actionButton}
        onPress={handleMorePress}
        delayPressIn={0}
        hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
      >
        <MoreVertical size={18} color={colors.textSecondary} />
      </TouchableOpacity>
    </Animated.View>
  );
};

export const TrackItem = React.memo(TrackItemComponent, (prev, next) => {
  if (prev.isReordering !== next.isReordering) return false;
  if (prev.isDragging !== next.isDragging) return false;
  if (prev.isDropTarget !== next.isDropTarget) return false;
  if (prev.index !== next.index) return false;
  if (prev.playlistId !== next.playlistId) return false;
  if (prev.style !== next.style) return false;

  const prevId = prev.track.youtubeId || (prev.track as any).id || (prev.track as any)._id;
  const nextId = next.track.youtubeId || (next.track as any).id || (next.track as any)._id;
  if (prevId !== nextId || prev.track.title !== next.track.title) return false;

  const prevShift = getTrackShiftOffset(prev.index, prev.draggingIndex, prev.hoverIndex);
  const nextShift = getTrackShiftOffset(next.index, next.draggingIndex, next.hoverIndex);
  if (prevShift !== nextShift) return false;

  return true;
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radii.md,
    marginVertical: 2,
    height: 64,
  },
  contentPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeContainer: {
    backgroundColor: 'rgba(25, 198, 106, 0.08)',
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3.5,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  artworkWrapper: {
    width: 48,
    height: 48,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  indexBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  fallbackBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 9, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoContainer: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 3,
  },
  activeTitle: {
    color: colors.primary,
    fontWeight: '700',
  },
  activeText: {
    color: colors.primary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radii.xs,
    marginRight: 6,
  },
  offlineBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 12.5,
    flexShrink: 1,
  },
  duration: {
    color: colors.textMuted,
    fontSize: 11.5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionButton: {
    padding: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandleWrapper: {
    width: 42,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    paddingHorizontal: 6,
  },
  dragBar: {
    width: 18,
    height: 2.2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 1.5,
    marginVertical: 2,
  },
  dragBarActive: {
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 4,
    elevation: 4,
  },
  thumbDurationBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 3.5,
    paddingVertical: 1,
    borderRadius: 2.5,
  },
  thumbDurationText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '700',
  },
  containerDragging: {
    backgroundColor: '#1E2420',
    borderColor: 'rgba(25, 198, 106, 0.45)',
    borderWidth: 1.5,
    borderRadius: radii.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.85,
    shadowRadius: 18,
    elevation: 30,
    zIndex: 99999,
  },
  containerDropTarget: {
    borderTopWidth: 2.5,
    borderTopColor: colors.primary,
    backgroundColor: 'rgba(25, 198, 106, 0.08)',
  },
});
