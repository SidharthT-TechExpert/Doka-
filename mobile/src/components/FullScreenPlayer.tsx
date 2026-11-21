import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Modal,
  SafeAreaView,
  Dimensions,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { usePlayerStore } from '../store/playerStore';
import { MusicApi } from '../api/client';
import {
  ChevronDown,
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
} from 'lucide-react-native';

const { width } = Dimensions.get('window');
const ARTWORK_SIZE = width - 48;

export const FullScreenPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    positionMs,
    durationMs,
    isFullScreen,
    isShuffled,
    repeatMode,
    likedTrackIds,
    setFullScreen,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekTo,
    toggleLike,
    toggleShuffle,
    toggleRepeat,
  } = usePlayerStore();

  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id) : '';
  const isLiked = likedTrackIds.includes(trackId);

  // Fetch lyrics when track changes
  useEffect(() => {
    if (trackId && showLyrics) {
      setLoadingLyrics(true);
      MusicApi.getLyrics(trackId)
        .then((res) => {
          setLyrics(res.plainLyrics || 'Lyrics are not available for this song.');
        })
        .catch(() => {
          setLyrics('Could not load lyrics.');
        })
        .finally(() => setLoadingLyrics(false));
    }
  }, [trackId, showLyrics]);

  if (!currentTrack) return null;

  const formatTime = (ms: number): string => {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Modal
      visible={isFullScreen}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => setFullScreen(false)}
    >
      <SafeAreaView style={styles.container}>
        {/* Top Navigation */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setFullScreen(false)}
          >
            <ChevronDown size={28} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerSubtitle}>PLAYING FROM PLAYLIST</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Ad-Free YouTube Music
            </Text>
          </View>

          <TouchableOpacity style={styles.headerButton}>
            <MoreVertical size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Main Album Artwork */}
          <View style={styles.artworkContainer}>
            <Image
              source={{ uri: currentTrack.thumbnailUrl }}
              style={styles.artwork}
              resizeMode="cover"
            />
          </View>

          {/* Track Metadata & Heart Button */}
          <View style={styles.metadataContainer}>
            <View style={styles.trackInfo}>
              <Text style={styles.title} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <Text style={styles.artist} numberOfLines={1}>
                {currentTrack.artist}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => toggleLike(trackId)}
              style={styles.heartButton}
            >
              <Heart
                size={26}
                color={isLiked ? '#1DB954' : '#B3B3B3'}
                fill={isLiked ? '#1DB954' : 'transparent'}
              />
            </TouchableOpacity>
          </View>

          {/* Scrubber / Slider */}
          <View style={styles.sliderContainer}>
            <Slider
              style={styles.slider}
              value={positionMs}
              minimumValue={0}
              maximumValue={durationMs > 0 ? durationMs : 1}
              minimumTrackTintColor="#1DB954"
              maximumTrackTintColor="#535353"
              thumbTintColor="#FFFFFF"
              onSlidingComplete={seekTo}
            />
            <View style={styles.timeLabels}>
              <Text style={styles.timeText}>{formatTime(positionMs)}</Text>
              <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
            </View>
          </View>

          {/* Playback Controls */}
          <View style={styles.controlsContainer}>
            <TouchableOpacity onPress={toggleShuffle}>
              <Shuffle size={24} color={isShuffled ? '#1DB954' : '#B3B3B3'} />
            </TouchableOpacity>

            <TouchableOpacity onPress={previousTrack}>
              <SkipBack size={32} color="#FFFFFF" fill="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.playPauseButton}
              onPress={togglePlayPause}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#000000" />
              ) : isPlaying ? (
                <Pause size={28} color="#000000" fill="#000000" />
              ) : (
                <Play size={28} color="#000000" fill="#000000" style={{ marginLeft: 3 }} />
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={nextTrack}>
              <SkipForward size={32} color="#FFFFFF" fill="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity onPress={toggleRepeat}>
              {repeatMode === 'one' ? (
                <Repeat1 size={24} color="#1DB954" />
              ) : (
                <Repeat size={24} color={repeatMode === 'all' ? '#1DB954' : '#B3B3B3'} />
              )}
            </TouchableOpacity>
          </View>

          {/* Lyrics / Card Section */}
          <View style={styles.lyricsCard}>
            <View style={styles.lyricsHeader}>
              <Text style={styles.lyricsTitle}>Lyrics</Text>
              <TouchableOpacity
                onPress={() => setShowLyrics(!showLyrics)}
                style={styles.lyricsToggle}
              >
                <FileText size={18} color="#B3B3B3" />
                <Text style={styles.lyricsToggleText}>
                  {showLyrics ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            </View>

            {showLyrics && (
              <View style={styles.lyricsContent}>
                {loadingLyrics ? (
                  <ActivityIndicator size="small" color="#1DB954" />
                ) : (
                  <Text style={styles.lyricsBody}>{lyrics}</Text>
                )}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  headerButton: {
    padding: 6,
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerSubtitle: {
    color: '#B3B3B3',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 40,
    alignItems: 'center',
  },
  artworkContainer: {
    marginTop: 20,
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 10,
    backgroundColor: '#282828',
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  metadataContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 32,
  },
  trackInfo: {
    flex: 1,
    marginRight: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  artist: {
    color: '#B3B3B3',
    fontSize: 16,
    marginTop: 4,
  },
  heartButton: {
    padding: 8,
  },
  sliderContainer: {
    width: '100%',
    marginTop: 24,
  },
  slider: {
    width: '100%',
    height: 40,
  },
  timeLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -8,
  },
  timeText: {
    color: '#B3B3B3',
    fontSize: 12,
  },
  controlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 20,
    paddingHorizontal: 8,
  },
  playPauseButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  lyricsCard: {
    width: '100%',
    backgroundColor: '#242424',
    borderRadius: 16,
    padding: 20,
    marginTop: 36,
  },
  lyricsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lyricsTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  lyricsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lyricsToggleText: {
    color: '#B3B3B3',
    fontSize: 14,
  },
  lyricsContent: {
    marginTop: 16,
  },
  lyricsBody: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '500',
  },
});
