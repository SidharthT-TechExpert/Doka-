import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { TrackData } from '../api/client';
import { usePlayerStore } from '../store/playerStore';
import { MoreVertical, Heart } from 'lucide-react-native';

interface TrackItemProps {
  track: TrackData;
  index?: number;
  queue?: TrackData[];
}

export const TrackItem: React.FC<TrackItemProps> = ({ track, index, queue }) => {
  const { currentTrack, isPlaying, playTrack, likedTrackIds, toggleLike } = usePlayerStore();

  const trackId = track.youtubeId || (track as any).id;
  const currentId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id) : null;
  const isCurrent = currentId === trackId;
  const isLiked = likedTrackIds.includes(trackId);

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.7}
      onPress={() => playTrack(track, queue)}
    >
      {track.thumbnailUrl ? (
        <Image source={{ uri: track.thumbnailUrl }} style={styles.thumbnail} />
      ) : typeof index === 'number' ? (
        <View style={styles.indexBox}>
          <Text style={[styles.indexText, isCurrent && styles.activeText]}>
            {index + 1}
          </Text>
        </View>
      ) : null}

      <View style={styles.infoContainer}>
        <Text
          style={[styles.title, isCurrent && styles.activeText]}
          numberOfLines={1}
        >
          {track.title}
        </Text>
        <Text style={styles.artist} numberOfLines={1}>
          {track.artist}
        </Text>
      </View>

      <TouchableOpacity
        style={styles.actionButton}
        onPress={() => toggleLike(trackId)}
      >
        <Heart
          size={18}
          color={isLiked ? '#1DB954' : '#535353'}
          fill={isLiked ? '#1DB954' : 'transparent'}
        />
      </TouchableOpacity>

      <TouchableOpacity style={styles.actionButton}>
        <MoreVertical size={18} color="#B3B3B3" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 4,
    backgroundColor: '#282828',
  },
  indexBox: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: '#B3B3B3',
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
  },
  artist: {
    color: '#B3B3B3',
    fontSize: 13,
    marginTop: 3,
  },
  activeText: {
    color: '#1DB954',
  },
  actionButton: {
    padding: 8,
    marginLeft: 4,
  },
});
