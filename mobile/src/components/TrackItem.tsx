import React, { useState, useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { TrackData } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { MoreVertical, Heart, Volume2, ArrowDownToLine, CheckCircle2 } from 'lucide-react-native';

interface TrackItemProps {
  track: TrackData;
  index?: number;
  queue?: TrackData[];
}

export const TrackItem: React.FC<TrackItemProps> = React.memo(({ track, index, queue }) => {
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
      if (isLoading) {
        // Already loading this track, ignore rapid duplicate taps
        return;
      }
      // Toggle play/pause if already active
      togglePlayPause();
      return;
    }
    playTrack(track, queue);
  };

  return (
    <TouchableOpacity
      style={[styles.container, isCurrent && styles.activeContainer]}
      activeOpacity={0.7}
      onPress={handleItemPress}
    >
      <View style={styles.artworkWrapper}>
        {track.thumbnailUrl ? (
          <Image source={{ uri: track.thumbnailUrl }} style={styles.thumbnail} />
        ) : typeof index === 'number' ? (
          <View style={styles.indexBox}>
            <Text style={[styles.indexText, isCurrent && styles.activeText]}>
              {index + 1}
            </Text>
          </View>
        ) : null}

        {isCurrent && isPlaying && (
          <View style={styles.playingOverlay}>
            <Volume2 size={18} color="#1DB954" strokeWidth={2.5} />
          </View>
        )}
      </View>

      <View style={styles.infoContainer}>
        <Text
          style={[styles.title, isCurrent && styles.activeText]}
          numberOfLines={1}
        >
          {track.title}
        </Text>
        <View style={styles.metaRow}>
          {isDownloaded && (
            <View style={styles.offlineBadge}>
              <CheckCircle2 size={11} color="#1DB954" />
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

      {/* Offline Download Button */}
      <TouchableOpacity
        style={styles.actionButton}
        onPress={handleToggleDownload}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        {isDownloading ? (
          <ActivityIndicator size="small" color="#1DB954" style={{ transform: [{ scale: 0.8 }] }} />
        ) : isDownloaded ? (
          <CheckCircle2 size={18} color="#1DB954" />
        ) : (
          <ArrowDownToLine size={18} color="#555555" />
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.actionButton}
        onPress={() => toggleLike(trackId)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Heart
          size={18}
          color={isLiked ? '#1DB954' : '#4E4E4E'}
          fill={isLiked ? '#1DB954' : 'transparent'}
        />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.actionButton}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <MoreVertical size={18} color="#777777" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginHorizontal: 8,
    marginVertical: 2,
  },
  activeContainer: {
    backgroundColor: 'rgba(29, 185, 84, 0.08)',
  },
  artworkWrapper: {
    position: 'relative',
    width: 48,
    height: 48,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: '#1e1e1e',
  },
  playingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBox: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: '#8E8E93',
    fontSize: 14,
    fontWeight: '600',
  },
  infoContainer: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  offlineBadgeText: {
    color: '#1DB954',
    fontSize: 10,
    fontWeight: '700',
  },
  artist: {
    color: '#9E9E9E',
    fontSize: 13,
    fontWeight: '400',
    maxWidth: '70%',
  },
  duration: {
    color: '#666666',
    fontSize: 12,
  },
  activeText: {
    color: '#1DB954',
    fontWeight: '700',
  },
  actionButton: {
    padding: 6,
    marginLeft: 2,
  },
});
