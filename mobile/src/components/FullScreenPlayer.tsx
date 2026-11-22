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
  RotateCcw,
  RotateCw,
  Sparkles,
} from 'lucide-react-native';

const { width } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(width - 56, 360);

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
    seekForward,
    seekBackward,
    toggleLike,
    toggleShuffle,
    toggleRepeat,
  } = usePlayerStore();

  const [activeTab, setActiveTab] = useState<'song' | 'lyrics'>('song');
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);

  // Local drag state for smooth, unhindered scrubber dragging
  const [isDragging, setIsDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id || (currentTrack as any)._id) : '';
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

  const displayPosition = isDragging ? dragValue : positionMs;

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
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <ChevronDown size={28} color="#FFFFFF" />
            </TouchableOpacity>

            {/* YouTube Music Style Pill Switcher */}
            <View style={styles.tabSwitcher}>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'song' && styles.tabButtonActive]}
                onPress={() => setActiveTab('song')}
                activeOpacity={0.8}
              >
                <Music2 size={14} color={activeTab === 'song' ? '#FFFFFF' : '#888888'} />
                <Text style={[styles.tabButtonText, activeTab === 'song' && styles.tabButtonTextActive]}>
                  Song
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
                onPress={() => setActiveTab('lyrics')}
                activeOpacity={0.8}
              >
                <FileText size={14} color={activeTab === 'lyrics' ? '#FFFFFF' : '#888888'} />
                <Text style={[styles.tabButtonText, activeTab === 'lyrics' && styles.tabButtonTextActive]}>
                  Lyrics
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.headerButton}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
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

              {/* Track Metadata & Direct Audio Badge */}
              <View style={styles.metadataContainer}>
                <View style={styles.trackInfo}>
                  <Text style={styles.title} numberOfLines={1}>
                    {currentTrack.title}
                  </Text>
                  <View style={styles.artistRow}>
                    <Text style={styles.artist} numberOfLines={1}>
                      {currentTrack.artist || 'Doga Pure Music'}
                    </Text>
                    <View style={styles.qualityBadge}>
                      <Text style={styles.qualityText}>320K HQ</Text>
                    </View>
                  </View>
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

              {/* Scrubber / Slider with Real-time Seeking */}
              <View style={styles.sliderContainer}>
                <Slider
                  style={styles.slider}
                  value={displayPosition}
                  minimumValue={0}
                  maximumValue={durationMs > 0 ? durationMs : 1}
                  minimumTrackTintColor="#1DB954"
                  maximumTrackTintColor="rgba(255, 255, 255, 0.2)"
                  thumbTintColor="#FFFFFF"
                  onSlidingStart={() => {
                    setIsDragging(true);
                    setDragValue(positionMs);
                  }}
                  onValueChange={(val) => {
                    setDragValue(val);
                  }}
                  onSlidingComplete={async (val) => {
                    setIsDragging(false);
                    await seekTo(val);
                  }}
                />
                <View style={styles.timeLabels}>
                  <Text style={styles.timeText}>{formatTime(displayPosition)}</Text>
                  <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
                </View>
              </View>

              {/* Primary Playback Controls Row: Prev, -10s, Play/Pause, +10s, Next */}
              <View style={styles.primaryControlsContainer}>
                {/* Previous Track */}
                <TouchableOpacity
                  onPress={previousTrack}
                  style={styles.skipButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.8}
                >
                  <SkipBack size={28} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>

                {/* Rewind 10 Seconds */}
                <TouchableOpacity
                  onPress={() => seekBackward(10)}
                  style={styles.seekButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.7}
                >
                  <RotateCcw size={28} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.seekButtonText}>10</Text>
                </TouchableOpacity>

                {/* Main Play / Pause Button */}
                <TouchableOpacity
                  style={styles.playPauseButton}
                  onPress={togglePlayPause}
                  activeOpacity={0.88}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#000000" />
                  ) : isPlaying ? (
                    <Pause size={32} color="#000000" fill="#000000" />
                  ) : (
                    <Play size={32} color="#000000" fill="#000000" style={{ marginLeft: 3 }} />
                  )}
                </TouchableOpacity>

                {/* Forward 10 Seconds */}
                <TouchableOpacity
                  onPress={() => seekForward(10)}
                  style={styles.seekButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.7}
                >
                  <RotateCw size={28} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.seekButtonText}>10</Text>
                </TouchableOpacity>

                {/* Next Track */}
                <TouchableOpacity
                  onPress={nextTrack}
                  style={styles.skipButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.8}
                >
                  <SkipForward size={28} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Secondary Controls Row: Shuffle & Repeat */}
              <View style={styles.secondaryControlsContainer}>
                <TouchableOpacity
                  onPress={toggleShuffle}
                  style={styles.secondaryButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  activeOpacity={0.8}
                >
                  <Shuffle size={20} color={isShuffled ? '#1DB954' : '#8E8E93'} />
                  {isShuffled && <View style={styles.activeDot} />}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={toggleRepeat}
                  style={styles.secondaryButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  activeOpacity={0.8}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 size={20} color="#1DB954" />
                  ) : (
                    <Repeat size={20} color={repeatMode === 'all' ? '#1DB954' : '#8E8E93'} />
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
                  <View style={styles.lyricsSnippetTitleRow}>
                    <Sparkles size={16} color="#1DB954" />
                    <Text style={styles.lyricsSnippetTitle}>Lyrics</Text>
                  </View>
                  <Text style={styles.lyricsSnippetOpen}>Show Full</Text>
                </View>
                <Text style={styles.lyricsSnippetText} numberOfLines={2}>
                  Tap to view synchronized lyrics on Doga...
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
    marginTop: 14,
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
    marginTop: 24,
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
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  artist: {
    color: '#B3B3B3',
    fontSize: 15,
    fontWeight: '500',
    maxWidth: '75%',
  },
  qualityBadge: {
    backgroundColor: 'rgba(29, 185, 84, 0.15)',
    borderColor: '#1DB954',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  qualityText: {
    color: '#1DB954',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heartButton: {
    padding: 4,
  },
  sliderContainer: {
    width: '100%',
    marginTop: 16,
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
  primaryControlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 14,
    paddingHorizontal: 8,
  },
  skipButton: {
    padding: 8,
  },
  seekButton: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
  },
  seekButtonText: {
    position: 'absolute',
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    top: 17,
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
  secondaryControlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 14,
    paddingHorizontal: 36,
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1DB954',
    marginTop: 4,
  },
  lyricsSnippetCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 14,
    padding: 16,
    marginTop: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  lyricsSnippetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lyricsSnippetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
