import React, { useState, useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { Play, Pause, SkipForward, Heart, Music } from 'lucide-react-native';
import { colors, radii, typography } from '../theme/theme';

// Separate progress component that re-renders every tick without causing full MiniPlayer re-render
const MiniPlayerProgress: React.FC = React.memo(() => {
  const positionMs = usePlayerStore((s) => s.positionMs);
  const durationMs = usePlayerStore((s) => s.durationMs);

  const safePos = typeof positionMs === 'number' && !isNaN(positionMs) && isFinite(positionMs) ? Math.max(0, positionMs) : 0;
  const safeDur = typeof durationMs === 'number' && !isNaN(durationMs) && isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const progressPercent = safeDur > 0 ? (safePos / safeDur) * 100 : 0;

  return (
    <View style={styles.progressBarBackground}>
      <View style={[styles.progressBarFill, { width: `${Math.min(progressPercent, 100)}%` }]} />
    </View>
  );
});

export const MiniPlayer: React.FC = () => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const setFullScreen = usePlayerStore((s) => s.setFullScreen);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const toggleLike = usePlayerStore((s) => s.toggleLike);

  // Artwork fallback error state - MUST BE DECLARED UNCONDITIONALLY AT TOP LEVEL
  const [imgErrorLevel, setImgErrorLevel] = useState(0);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id || '') : '';
  const isLiked = trackId ? likedTrackIds.includes(trackId) : false;

  useEffect(() => {
    setImgErrorLevel(0);
  }, [trackId]);

  if (!currentTrack) return null;

  const getArtworkUri = (): string | null => {
    const local = DownloadService.getLocalArtworkUri(trackId);
    if (local && imgErrorLevel === 0) return local;

    const rawRemote = currentTrack.thumbnailUrl;
    if (imgErrorLevel === 0 && rawRemote) return rawRemote;
    if (imgErrorLevel <= 1 && trackId) return `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`;
    if (trackId) return `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg`;
    return null;
  };

  const artworkUri = getArtworkUri();
  const displayTitle = currentTrack.title?.startsWith('Track ') ? 'Playing Track' : currentTrack.title;

  return (
    <View style={styles.container}>
      {/* Micro Progress Bar on Top - Isolated component to avoid full re-render */}
      <MiniPlayerProgress />

      <TouchableOpacity
        style={styles.content}
        activeOpacity={0.92}
        delayPressIn={0}
        onPress={() => setFullScreen(true)}
      >
        {/* Album Artwork (offline-aware with multi-tier fallback) */}
        {artworkUri ? (
          <Image
            key={`${trackId}-${imgErrorLevel}`}
            source={{ uri: artworkUri }}
            style={styles.thumbnail}
            onError={() => setImgErrorLevel((prev: number) => prev + 1)}
          />
        ) : (
          <View style={styles.thumbnailFallback}>
            <Music size={18} color={colors.textSecondary} />
          </View>
        )}

        {/* Title & Artist */}
        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {displayTitle}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {currentTrack.artist || 'Doga Pure Audio'}
          </Text>
        </View>

        {/* Favorite Heart Button */}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => toggleLike(trackId)}
          delayPressIn={0}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <Heart
            size={19}
            color={isLiked ? colors.primary : colors.textMuted}
            fill={isLiked ? colors.primary : 'transparent'}
          />
        </TouchableOpacity>

        {/* Play/Pause Button */}
        <TouchableOpacity
          style={styles.playButtonWrapper}
          onPress={togglePlayPause}
          delayPressIn={0}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : isPlaying ? (
            <Pause size={18} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play size={18} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>

        {/* Next Track Button */}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={nextTrack}
          delayPressIn={0}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
        >
          <SkipForward size={19} color={colors.textSecondary} fill={colors.textSecondary} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  progressBarBackground: {
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    width: '100%',
  },
  progressBarFill: {
    height: 2.5,
    backgroundColor: colors.primary,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
  },
  thumbnailFallback: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
    marginLeft: 12,
    marginRight: 6,
    justifyContent: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '400',
  },
  iconButton: {
    padding: 7,
  },
  playButtonWrapper: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
  },
});
