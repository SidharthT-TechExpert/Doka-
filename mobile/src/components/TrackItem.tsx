import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { TrackData } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { MoreVertical, Heart, Volume2 } from 'lucide-react-native';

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
  const isLiked = usePlayerStore((s) => s.likedTrackIds.includes(trackId));
  const playTrack = usePlayerStore((s) => s.playTrack);
  const toggleLike = usePlayerStore((s) => s.toggleLike);

  return (
    <TouchableOpacity
      style={[styles.container, isCurrent && styles.activeContainer]}
      activeOpacity={0.7}
      onPress={() => playTrack(track, queue)}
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
          <Text style={styles.artist} numberOfLines={1}>
            {track.artist || 'Unknown Artist'}
          </Text>
          {track.durationFormatted ? (
            <Text style={styles.duration}> • {track.durationFormatted}</Text>
          ) : null}
        </View>
      </View>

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
  },
  artist: {
    color: '#9E9E9E',
    fontSize: 13,
    fontWeight: '400',
    maxWidth: '80%',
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
    marginLeft: 4,
  },
});
