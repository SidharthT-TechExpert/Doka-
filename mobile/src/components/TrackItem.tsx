import React, { useState, useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { TrackData } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { MoreVertical, Heart, Volume2, ArrowDownToLine, CheckCircle2, Music } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';
import { TrackActionModal } from './TrackActionModal';

interface TrackItemProps {
  track: TrackData;
  index?: number;
  queue?: TrackData[];
  playlistId?: string;
  onTrackRemoved?: (trackId: string) => void;
}

export const TrackItem: React.FC<TrackItemProps> = React.memo(({ track, index, queue, playlistId, onTrackRemoved }) => {
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const trackId = track.youtubeId || (track as any).id;

  const isCurrent = usePlayerStore((s) => {
    const curId = s.currentTrack ? (s.currentTrack.youtubeId || (s.currentTrack as any).id) : null;
    return curId === trackId;
  });
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const isLiked = usePlayerStore((s) => s.likedTrackIds.includes(trackId));
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleLike = usePlayerStore((s) => s.toggleLike);

  const [isDownloaded, setIsDownloaded] = useState(() => DownloadService.isDownloaded(trackId));
  const [isDownloading, setIsDownloading] = useState(false);
  const [imageError, setImageError] = useState(false);

  const fallbackUri = trackId ? `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg` : null;
  const imageSource = imageError && fallbackUri
    ? { uri: fallbackUri }
    : track.thumbnailUrl
      ? { uri: track.thumbnailUrl }
      : fallbackUri
        ? { uri: fallbackUri }
        : null;

  useEffect(() => {
    setIsDownloaded(DownloadService.isDownloaded(trackId));
    const unsubscribe = DownloadService.subscribe(() => {
      setIsDownloaded(DownloadService.isDownloaded(trackId));
    });
    return unsubscribe;
  }, [trackId]);

  const handleToggleDownload = async () => {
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
  };

  const handleItemPress = () => {
    if (isCurrent) {
      if (isLoading) return;
      togglePlayPause();
      return;
    }
    playTrack(track, queue);
  };

  return (
    <TouchableOpacity
      style={[styles.container, isCurrent && styles.activeContainer]}
      activeOpacity={0.75}
      onPress={handleItemPress}
    >
      {/* Active Track Subtle Left Indicator */}
      {isCurrent && <View style={styles.activeBar} />}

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

        {/* Live Audio Waves / Playing Overlay */}
        {isCurrent && (
          <View style={styles.playingOverlay}>
            {isLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : isPlaying ? (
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
          {track.durationFormatted ? (
            <Text style={styles.duration}> • {track.durationFormatted}</Text>
          ) : null}
        </View>
      </View>

      {/* Actions: Download, Favorite, More */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={handleToggleDownload}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          {isDownloading ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ transform: [{ scale: 0.75 }] }} />
          ) : isDownloaded ? (
            <CheckCircle2 size={17} color={colors.primary} />
          ) : (
            <ArrowDownToLine size={17} color={colors.textMuted} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => toggleLike(trackId)}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <Heart
            size={17}
            color={isLiked ? colors.primary : colors.textMuted}
            fill={isLiked ? colors.primary : 'transparent'}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => setShowOptionsModal(true)}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <MoreVertical size={17} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      <TrackActionModal
        visible={showOptionsModal}
        track={track}
        playlistId={playlistId}
        onClose={() => setShowOptionsModal(false)}
        onTrackRemovedFromPlaylist={onTrackRemoved}
      />
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: radii.md,
    marginHorizontal: 8,
    marginVertical: 1.5,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  activeContainer: {
    backgroundColor: colors.primaryMuted,
  },
  activeBar: {
    position: 'absolute',
    left: 4,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  artworkWrapper: {
    position: 'relative',
    width: 48,
    height: 48,
    borderRadius: radii.sm + 2,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: radii.sm + 2,
    backgroundColor: colors.bgElevated,
  },
  fallbackBox: {
    width: 48,
    height: 48,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
  },
  playingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 9, 0.65)',
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  infoContainer: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
    justifyContent: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  activeTitle: {
    color: colors.primary,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primaryGlow,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radii.xs,
  },
  offlineBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '400',
    maxWidth: '72%',
  },
  duration: {
    color: colors.textMuted,
    fontSize: 12,
  },
  activeText: {
    color: colors.primary,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionButton: {
    padding: 7,
  },
});
