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
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
  Music2,
  Share2,
} from 'lucide-react-native';

const { width } = Dimensions.get('window');
const ARTWORK_SIZE = width - 56;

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

  const [activeTab, setActiveTab] = useState<'song' | 'lyrics'>('song');
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id) : '';
  const isLiked = likedTrackIds.includes(trackId);

  // Fetch lyrics when track changes
  useEffect(() => {
    if (trackId && activeTab === 'lyrics') {
      setLoadingLyrics(true);
      MusicApi.getLyrics(trackId)
        .then((res) => {
          setLyrics(res.plainLyrics || 'Lyrics are not available for this track.');
        })
        .catch(() => {
          setLyrics('Could not load lyrics for this track.');
        })
        .finally(() => setLoadingLyrics(false));
    }
  }, [trackId, activeTab]);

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
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0e3820', '#102219', '#080c09', '#060606']}
        style={styles.gradientContainer}
      >
        <SafeAreaView style={styles.safeArea}>
          {/* Top Bar Header */}
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => setFullScreen(false)}
            >
              <ChevronDown size={28} color="#FFFFFF" />
            </TouchableOpacity>

            {/* YouTube Music Style Pill Switcher */}
            <View style={styles.tabSwitcher}>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'song' && styles.tabButtonActive]}
                onPress={() => setActiveTab('song')}
              >
                <Music2 size={14} color={activeTab === 'song' ? '#FFFFFF' : '#888888'} />
                <Text style={[styles.tabButtonText, activeTab === 'song' && styles.tabButtonTextActive]}>
                  Song
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
                onPress={() => setActiveTab('lyrics')}
              >
                <FileText size={14} color={activeTab === 'lyrics' ? '#FFFFFF' : '#888888'} />
                <Text style={[styles.tabButtonText, activeTab === 'lyrics' && styles.tabButtonTextActive]}>
                  Lyrics
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.headerButton}>
              <MoreVertical size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {activeTab === 'song' ? (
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
                    {currentTrack.artist || 'Doka Pure Music'}
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={() => toggleLike(trackId)}
                  style={styles.heartButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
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
                  maximumTrackTintColor="rgba(255, 255, 255, 0.2)"
                  thumbTintColor="#FFFFFF"
                  onSlidingComplete={seekTo}
                />
                <View style={styles.timeLabels}>
                  <Text style={styles.timeText}>{formatTime(positionMs)}</Text>
                  <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
                </View>
              </View>

              {/* Playback Controls Row */}
              <View style={styles.controlsContainer}>
                <TouchableOpacity
                  onPress={toggleShuffle}
                  style={styles.controlIconWrapper}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Shuffle size={22} color={isShuffled ? '#1DB954' : '#8E8E93'} />
                  {isShuffled && <View style={styles.activeDot} />}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={previousTrack}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <SkipBack size={32} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.playPauseButton}
                  onPress={togglePlayPause}
                  activeOpacity={0.88}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : isPlaying ? (
                    <Pause size={30} color="#000000" fill="#000000" />
                  ) : (
                    <Play size={30} color="#000000" fill="#000000" style={{ marginLeft: 3 }} />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={nextTrack}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <SkipForward size={32} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={toggleRepeat}
                  style={styles.controlIconWrapper}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 size={22} color="#1DB954" />
                  ) : (
                    <Repeat size={22} color={repeatMode === 'all' ? '#1DB954' : '#8E8E93'} />
                  )}
                  {repeatMode !== 'off' && <View style={styles.activeDot} />}
                </TouchableOpacity>
              </View>

              {/* Bottom Quick Lyrics Preview Card */}
              <TouchableOpacity
                style={styles.lyricsSnippetCard}
                activeOpacity={0.85}
                onPress={() => setActiveTab('lyrics')}
              >
                <View style={styles.lyricsSnippetHeader}>
                  <Text style={styles.lyricsSnippetTitle}>Lyrics</Text>
                  <Text style={styles.lyricsSnippetOpen}>Show Full</Text>
                </View>
                <Text style={styles.lyricsSnippetText} numberOfLines={2}>
                  Tap to view synchronized lyrics on Doka...
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            /* Full Lyrics View */
            <ScrollView
              contentContainerStyle={styles.lyricsScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {loadingLyrics ? (
                <View style={styles.lyricsLoadingBox}>
                  <ActivityIndicator size="large" color="#1DB954" />
                  <Text style={styles.lyricsLoadingText}>Loading lyrics...</Text>
                </View>
              ) : (
                <View style={styles.lyricsBox}>
                  <Text style={styles.lyricsHeading}>Lyrics for {currentTrack.title}</Text>
                  <Text style={styles.lyricsBodyText}>{lyrics}</Text>
                </View>
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
};

const styles = StyleSheet.create({
  gradientContainer: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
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
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
    padding: 3,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  tabButtonActive: {
    backgroundColor: '#1DB954',
  },
  tabButtonText: {
    color: '#8E8E93',
    fontSize: 12,
    fontWeight: '700',
  },
  tabButtonTextActive: {
    color: '#000000',
  },
  scrollContent: {
    paddingHorizontal: 28,
    paddingBottom: 40,
    alignItems: 'center',
  },
  artworkContainer: {
    marginTop: 18,
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.65,
    shadowRadius: 24,
    elevation: 16,
    backgroundColor: '#1e1e1e',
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
    marginTop: 28,
  },
  trackInfo: {
    flex: 1,
    marginRight: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  artist: {
    color: '#B3B3B3',
    fontSize: 15,
    marginTop: 4,
    fontWeight: '500',
  },
  heartButton: {
    padding: 4,
  },
  sliderContainer: {
    width: '100%',
    marginTop: 20,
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
    color: '#8E8E93',
    fontSize: 12,
    fontWeight: '600',
  },
  controlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 16,
    paddingHorizontal: 4,
  },
  controlIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1DB954',
    marginTop: 4,
  },
  playPauseButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1DB954',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  lyricsSnippetCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 14,
    padding: 16,
    marginTop: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  lyricsSnippetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lyricsSnippetTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  lyricsSnippetOpen: {
    color: '#1DB954',
    fontSize: 12,
    fontWeight: '700',
  },
  lyricsSnippetText: {
    color: '#A0A0A0',
    fontSize: 13,
    marginTop: 6,
    lineHeight: 18,
  },
  lyricsScrollContent: {
    paddingHorizontal: 28,
    paddingVertical: 20,
    paddingBottom: 60,
  },
  lyricsLoadingBox: {
    alignItems: 'center',
    marginTop: 80,
    gap: 12,
  },
  lyricsLoadingText: {
    color: '#A0A0A0',
    fontSize: 14,
  },
  lyricsBox: {
    paddingTop: 10,
  },
  lyricsHeading: {
    color: '#1DB954',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 20,
  },
  lyricsBodyText: {
    color: '#FFFFFF',
    fontSize: 19,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
