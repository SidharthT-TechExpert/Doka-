import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Animated } from 'react-native';
import { TrackData } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { useModalStore } from '../store/modalStore';
import { DownloadService } from '../services/downloadService';
import { MoreVertical, Heart, Volume2, ArrowDownToLine, CheckCircle2, Music } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

interface TrackItemProps {
  track: TrackData;
  index?: number;
  queue?: TrackData[];
  playlistId?: string;
  onTrackRemoved?: (trackId: string) => void;
  isReordering?: boolean;
  isDragging?: boolean;
  dragHandlers?: any;
  style?: any;
}

export const TrackItem: React.FC<TrackItemProps> = React.memo(({
  track,
  index,
  queue,
  playlistId,
  onTrackRemoved,
  isReordering = false,
  isDragging = false,
  dragHandlers,
  style,
}) => {
  const trackId = track.youtubeId || (track as any).id || (track as any)._id || '';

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
  const [imageError, setImageError] = useState(false);

  const optimizeThumbnailUrl = (url?: string): string | undefined => {
    if (!url) return undefined;
    if (url.includes('googleusercontent.com') && url.includes('=w1200')) {
      return url.replace('=w1200-h1200', '=w180-h180');
    }
    return url;
  };

  const localArtworkUri = isDownloaded ? DownloadService.getLocalArtworkUri(trackId) : null;
  const fallbackUri = trackId ? `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg` : null;
  const optimizedRemote = optimizeThumbnailUrl(track.thumbnailUrl);
  const imageSource = localArtworkUri
    ? { uri: localArtworkUri }
    : imageError && fallbackUri
      ? { uri: fallbackUri, cache: 'force-cache' as const }
      : optimizedRemote
        ? { uri: optimizedRemote, cache: 'force-cache' as const }
        : fallbackUri
          ? { uri: fallbackUri, cache: 'force-cache' as const }
          : null;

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
    <AnimatedTouchable
      style={[
        styles.container,
        isCurrent && styles.activeContainer,
        isDragging && styles.containerDragging,
        style,
      ]}
      activeOpacity={0.7}
      delayPressIn={0}
      onPress={handleItemPress}
    >
      {/* Active Track Left Indicator Bar */}
      {isCurrent && <View style={styles.activeBar} />}

      {/* YouTube-style Drag Handle (on left edge) */}
      {isReordering && (
        <View
          {...(dragHandlers || {})}
          style={styles.dragHandleWrapper}
          hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
        >
          <View style={[styles.dragBar, isDragging && styles.dragBarActive]} />
          <View style={[styles.dragBar, isDragging && styles.dragBarActive]} />
        </View>
      )}

      {/* Album Artwork or Index */}
      <View style={styles.artworkWrapper}>
        {imageSource ? (
          <Image
            source={imageSource}
            style={styles.thumbnail}
            onError={() => setImageError(true)}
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
          {track.title}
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

      {/* Actions: Reordering mode shows 3-dot More button like YouTube */}
      {isReordering ? (
        <TouchableOpacity
          style={styles.actionButton}
          onPress={handleMorePress}
          delayPressIn={0}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <MoreVertical size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : (
        <View style={styles.actionsRow}>
          {isDownloading ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ transform: [{ scale: 0.75 }], padding: 4 }} />
          ) : isDownloaded ? (
            <TouchableOpacity
              style={styles.actionButton}
              onPress={handleToggleDownload}
              delayPressIn={0}
              hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
            >
              <CheckCircle2 size={16} color={colors.primary} />
            </TouchableOpacity>
          ) : null}

          {isLiked && (
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => toggleLike(trackId)}
              delayPressIn={0}
              hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
            >
              <Heart size={16} color={colors.primary} fill={colors.primary} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.actionButton}
            onPress={handleMorePress}
            delayPressIn={0}
            hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
          >
            <MoreVertical size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}
    </AnimatedTouchable>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: radii.md,
    marginVertical: 1,
    height: 64,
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
    width: 26,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  dragBar: {
    width: 17,
    height: 2.2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderRadius: 1.5,
    marginVertical: 2,
  },
  dragBarActive: {
    backgroundColor: '#fff',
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
    zIndex: 999,
  },
});
