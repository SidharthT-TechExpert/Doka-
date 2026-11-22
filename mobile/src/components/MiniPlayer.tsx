import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Platform } from 'react-native';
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
      {/* Top Micro Progress Bar */}
      <View style={styles.progressBarBackground}>
        <View style={[styles.progressBarFill, { width: `${Math.min(progressPercent, 100)}%` }]} />
      </View>

      <TouchableOpacity
        style={styles.content}
        activeOpacity={0.92}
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
            {currentTrack.artist || 'Doga Pure Music'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => toggleLike(trackId)}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Heart
            size={20}
            color={isLiked ? '#1DB954' : '#888888'}
            fill={isLiked ? '#1DB954' : 'transparent'}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.playButtonWrapper}
          onPress={togglePlayPause}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#1DB954" />
          ) : isPlaying ? (
            <Pause size={20} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Play size={20} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconButton}
          onPress={nextTrack}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <SkipForward size={20} color="#B3B3B3" fill="#B3B3B3" />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 88 : 66, // Floating cleanly above bottom tabs
    left: 8,
    right: 8,
    backgroundColor: '#1c1c1e',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 10,
  },
  progressBarBackground: {
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    width: '100%',
  },
  progressBarFill: {
    height: 2.5,
    backgroundColor: '#1DB954',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: 6,
    backgroundColor: '#282828',
  },
  textContainer: {
    flex: 1,
    marginLeft: 12,
    marginRight: 6,
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  artist: {
    color: '#9E9E9E',
    fontSize: 12,
    marginTop: 2,
    fontWeight: '400',
  },
  iconButton: {
    padding: 6,
    marginLeft: 2,
  },
  playButtonWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
  },
});
