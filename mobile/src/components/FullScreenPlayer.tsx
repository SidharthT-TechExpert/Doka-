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
  RotateCcw,
  RotateCw,
  Sparkles,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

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

  // Local drag state for smooth unhindered scrubber dragging
  const [isDragging, setIsDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id || (currentTrack as any)._id) : '';
  const isLiked = likedTrackIds.includes(trackId);

  // Fetch lyrics when track changes and lyrics tab is selected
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
        colors={colors.playerGradient}
        style={styles.gradientContainer}
      >
        <SafeAreaView style={styles.safeArea}>
          {/* Top Bar Header */}
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => setFullScreen(false)}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            >
              <ChevronDown size={28} color={colors.textPrimary} />
            </TouchableOpacity>

            {/* Segmented Pill Switcher */}
            <View style={styles.tabSwitcher}>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'song' && styles.tabButtonActive]}
                onPress={() => setActiveTab('song')}
                activeOpacity={0.8}
              >
                <Music2 size={14} color={activeTab === 'song' ? colors.textDark : colors.textSecondary} />
                <Text style={[styles.tabButtonText, activeTab === 'song' && styles.tabButtonTextActive]}>
                  Song
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
                onPress={() => setActiveTab('lyrics')}
                activeOpacity={0.8}
              >
                <FileText size={14} color={activeTab === 'lyrics' ? colors.textDark : colors.textSecondary} />
                <Text style={[styles.tabButtonText, activeTab === 'lyrics' && styles.tabButtonTextActive]}>
                  Lyrics
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.headerButton}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            >
              <MoreVertical size={22} color={colors.textPrimary} />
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
                      {currentTrack.artist || 'Doga Pure Audio'}
                    </Text>
                    <View style={styles.qualityBadge}>
                      <Text style={styles.qualityText}>320K HQ</Text>
                    </View>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => toggleLike(trackId)}
                  style={styles.heartButton}
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                >
                  <Heart
                    size={26}
                    color={isLiked ? colors.primary : colors.textSecondary}
                    fill={isLiked ? colors.primary : 'transparent'}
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
                  minimumTrackTintColor={colors.primary}
                  maximumTrackTintColor="rgba(255, 255, 255, 0.16)"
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
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                  activeOpacity={0.8}
                >
                  <SkipBack size={26} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>

                {/* Rewind 10 Seconds */}
                <TouchableOpacity
                  onPress={() => seekBackward(10)}
                  style={styles.seekButton}
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                  activeOpacity={0.7}
                >
                  <RotateCcw size={26} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.seekButtonText}>10</Text>
                </TouchableOpacity>

                {/* Prominent Center Play / Pause Floating Circle */}
                <TouchableOpacity
                  style={styles.playPauseButton}
                  onPress={togglePlayPause}
                  activeOpacity={0.88}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color={colors.textDark} />
                  ) : isPlaying ? (
                    <Pause size={30} color={colors.textDark} fill={colors.textDark} />
                  ) : (
                    <Play size={30} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 3 }} />
                  )}
                </TouchableOpacity>

                {/* Forward 10 Seconds */}
                <TouchableOpacity
                  onPress={() => seekForward(10)}
                  style={styles.seekButton}
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                  activeOpacity={0.7}
                >
                  <RotateCw size={26} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.seekButtonText}>10</Text>
                </TouchableOpacity>

                {/* Next Track */}
                <TouchableOpacity
                  onPress={nextTrack}
                  style={styles.skipButton}
                  hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                  activeOpacity={0.8}
                >
                  <SkipForward size={26} color="#FFFFFF" fill="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Secondary Controls: Shuffle & Repeat */}
              <View style={styles.secondaryControlsContainer}>
                <TouchableOpacity
                  onPress={toggleShuffle}
                  style={styles.secondaryButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.8}
                >
                  <Shuffle size={20} color={isShuffled ? colors.primary : colors.textMuted} />
                  {isShuffled && <View style={styles.activeDot} />}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={toggleRepeat}
                  style={styles.secondaryButton}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  activeOpacity={0.8}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 size={20} color={colors.primary} />
                  ) : (
                    <Repeat size={20} color={repeatMode === 'all' ? colors.primary : colors.textMuted} />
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
                    <Sparkles size={16} color={colors.primary} />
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
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={styles.lyricsLoadingText}>Loading lyrics...</Text>
                </View>
              ) : (
                <View style={styles.lyricsBox}>
                  <Text style={styles.lyricsHeading}>{currentTrack.title}</Text>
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: radii.full,
    padding: 3,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: radii.full,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabButtonText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  tabButtonTextActive: {
    color: colors.textDark,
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
    borderRadius: radii.xl,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.65,
    shadowRadius: 24,
    elevation: 16,
    backgroundColor: colors.bgElevated,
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
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '500',
    maxWidth: '75%',
  },
  qualityBadge: {
    backgroundColor: colors.primaryMuted,
    borderWidth: 1,
    borderColor: colors.borderActive,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.xs + 2,
  },
  qualityText: {
    color: colors.primary,
    fontSize: 9.5,
    fontWeight: '800',
  },
  heartButton: {
    padding: 6,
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
    paddingHorizontal: 4,
    marginTop: -8,
  },
  timeText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  primaryControlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 18,
    paddingHorizontal: 6,
  },
  skipButton: {
    padding: 10,
  },
  seekButton: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  seekButtonText: {
    position: 'absolute',
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    top: 17,
  },
  playPauseButton: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  secondaryControlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 24,
    paddingHorizontal: 12,
  },
  secondaryButton: {
    padding: 10,
    position: 'relative',
    alignItems: 'center',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
    position: 'absolute',
    bottom: 2,
  },
  lyricsSnippetCard: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderRadius: radii.lg,
    padding: 18,
    marginTop: 26,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  lyricsSnippetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  lyricsSnippetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lyricsSnippetTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  lyricsSnippetOpen: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  lyricsSnippetText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  lyricsScrollContent: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    paddingBottom: 60,
  },
  lyricsLoadingBox: {
    paddingTop: 80,
    alignItems: 'center',
    gap: 12,
  },
  lyricsLoadingText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  lyricsBox: {
    paddingVertical: 10,
  },
  lyricsHeading: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 20,
  },
  lyricsBodyText: {
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 30,
    fontWeight: '600',
    opacity: 0.88,
  },
});
