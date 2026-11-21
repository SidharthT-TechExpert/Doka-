import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { usePlayerStore } from '../store/playerStore';
import { Play, Pause, SkipForward, Heart } from 'lucide-react-native';

export const MiniPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    positionMs,
    durationMs,
    togglePlayPause,
    nextTrack,
    setFullScreen,
    likedTrackIds,
    toggleLike,
  } = usePlayerStore();

  if (!currentTrack) return null;

  const trackId = currentTrack.youtubeId || (currentTrack as any).id;
  const isLiked = likedTrackIds.includes(trackId);
  const progressPercent = durationMs > 0 ? (positionMs / durationMs) * 100 : 0;

  return (
    <View style={styles.container}>
      {/* Mini Progress Bar */}
      <View style={styles.progressBarBackground}>
        <View style={[styles.progressBarFill, { width: `${Math.min(progressPercent, 100)}%` }]} />
      </View>

      <TouchableOpacity
        style={styles.content}
        activeOpacity={0.9}
        onPress={() => setFullScreen(true)}
      >
        <Image
          source={{ uri: currentTrack.thumbnailUrl }}
          style={styles.thumbnail}
        />

        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {currentTrack.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {currentTrack.artist}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => toggleLike(trackId)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Heart
            size={20}
            color={isLiked ? '#1DB954' : '#B3B3B3'}
            fill={isLiked ? '#1DB954' : 'transparent'}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconButton}
          onPress={togglePlayPause}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : isPlaying ? (
            <Pause size={22} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play size={22} color="#FFFFFF" fill="#FFFFFF" />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconButton}
          onPress={nextTrack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <SkipForward size={22} color="#FFFFFF" fill="#FFFFFF" />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 50, // Just above bottom tabs
    left: 8,
    right: 8,
    backgroundColor: '#282828',
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 8,
  },
  progressBarBackground: {
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    width: '100%',
  },
  progressBarFill: {
    height: 2,
    backgroundColor: '#1DB954',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  thumbnail: {
    width: 42,
    height: 42,
    borderRadius: 4,
    backgroundColor: '#181818',
  },
  textContainer: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'System',
  },
  artist: {
    color: '#B3B3B3',
    fontSize: 12,
    marginTop: 2,
    fontFamily: 'System',
  },
  iconButton: {
    padding: 6,
    marginLeft: 6,
  },
});
