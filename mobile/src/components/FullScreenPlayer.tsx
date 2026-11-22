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
import { MusicApi, TrackData } from '../api/client';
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
  ListMusic,
  Volume2,
  Radio,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const { width } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(width - 56, 360);

type PlayerTab = 'song' | 'queue' | 'lyrics';

interface QueueTrackRowProps {
  track: TrackData;
  isActive?: boolean;
  onPress: () => void;
}

const QueueTrackRow: React.FC<QueueTrackRowProps> = ({ track, isActive = false, onPress }) => {
  const [imgErr, setImgErr] = useState(false);
  const tId = track.youtubeId || (track as any).id || (track as any)._id || '';
  const fallback = tId ? `https://i.ytimg.com/vi/${tId}/mqdefault.jpg` : null;
  const uri = imgErr && fallback ? fallback : (track.thumbnailUrl || fallback);

  return (
    <TouchableOpacity
      style={[styles.queueRow, isActive && styles.queueRowActive]}
      activeOpacity={0.75}
      onPress={onPress}
    >
      <View style={styles.queueThumbWrapper}>
        {uri ? (
          <Image source={{ uri }} style={styles.queueThumb} onError={() => setImgErr(true)} />
        ) : (
          <View style={styles.queueThumbFallback}>
            <Music2 size={16} color={colors.textMuted} />
          </View>
        )}
        {isActive && (
          <View style={styles.queueActiveOverlay}>
            <Volume2 size={14} color={colors.primary} />
          </View>
        )}
      </View>
      <View style={styles.queueInfo}>
        <Text style={[styles.queueTitle, isActive && styles.queueTitleActive]} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={styles.queueArtist} numberOfLines={1}>
          {track.artist || 'Doga Pure Audio'}
        </Text>
      </View>
      <Text style={styles.queueDuration}>
        {track.durationFormatted || (track.duration ? `${Math.floor(track.duration / 60)}:${(track.duration % 60).toString().padStart(2, '0')}` : '')}
      </Text>
    </TouchableOpacity>
  );
};

export const FullScreenPlayer: React.FC = () => {
  const {
    currentTrack,
    queue,
    currentIndex,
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
    playTrack,
    nextTrack,
    previousTrack,
    seekTo,
    seekForward,
    seekBackward,
    toggleLike,
    toggleShuffle,
    toggleRepeat,
  } = usePlayerStore();

  const [activeTab, setActiveTab] = useState<PlayerTab>('song');
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [relatedTracks, setRelatedTracks] = useState<TrackData[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  // Local drag state for smooth unhindered scrubber dragging
  const [isDragging, setIsDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);

  const trackId = currentTrack ? (currentTrack.youtubeId || (currentTrack as any).id || (currentTrack as any)._id) : '';
  const isLiked = likedTrackIds.includes(trackId);

  // Fetch lyrics when lyrics tab is selected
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

  // Fetch related / recommended tracks like YouTube Music auto-mix
  useEffect(() => {
    if (trackId) {
      setLoadingRelated(true);
      MusicApi.getRelatedTracks(trackId)
        .then((tracks) => {
          const filtered = tracks.filter((t) => {
            const id = t.youtubeId || (t as any).id || (t as any)._id;
            return id !== trackId;
          });
          setRelatedTracks(filtered);
        })
        .catch(() => setRelatedTracks([]))
        .finally(() => setLoadingRelated(false));
    }
  }, [trackId]);

  if (!currentTrack) return null;

  const formatTime = (ms: number): string => {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const displayPosition = isDragging ? dragValue : positionMs;

  // Calculate upcoming playlist queue items
  const curIdx = currentIndex >= 0 ? currentIndex : queue.findIndex((t) => {
    const tId = t.youtubeId || (t as any).id || (t as any)._id;
    return tId === trackId;
  });
  const upcomingQueueTracks = curIdx >= 0 ? queue.slice(curIdx + 1) : [];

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

            {/* Segmented Pill Switcher: Song | Up Next | Lyrics */}
            <View style={styles.tabSwitcher}>
              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'song' && styles.tabButtonActive]}
                onPress={() => setActiveTab('song')}
                activeOpacity={0.8}
              >
                <Music2 size={13} color={activeTab === 'song' ? colors.textDark : colors.textSecondary} />
                <Text style={[styles.tabButtonText, activeTab === 'song' && styles.tabButtonTextActive]}>
                  Song
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'queue' && styles.tabButtonActive]}
                onPress={() => setActiveTab('queue')}
                activeOpacity={0.8}
              >
                <ListMusic size={13} color={activeTab === 'queue' ? colors.textDark : colors.textSecondary} />
                <Text style={[styles.tabButtonText, activeTab === 'queue' && styles.tabButtonTextActive]}>
                  Up Next
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
                onPress={() => setActiveTab('lyrics')}
                activeOpacity={0.8}
              >
                <FileText size={13} color={activeTab === 'lyrics' ? colors.textDark : colors.textSecondary} />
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

              {/* YouTube Music Style Up Next Queue & Related Songs Section */}
              <View style={styles.queueContainer}>
                <View style={styles.queueHeaderRow}>
                  <View style={styles.queueHeaderTitleRow}>
                    <ListMusic size={18} color={colors.primary} />
                    <Text style={styles.queueSectionHeading}>Up Next</Text>
                    <View style={styles.queueCountPill}>
                      <Text style={styles.queueCountText}>
                        {upcomingQueueTracks.length > 0 ? `${upcomingQueueTracks.length} in queue` : 'Auto-Mix'}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.queueFullButton}
                    onPress={() => setActiveTab('queue')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={styles.queueFullButtonText}>Full Queue</Text>
                  </TouchableOpacity>
                </View>

                {/* Playlist upcoming tracks */}
                {upcomingQueueTracks.slice(0, 4).map((t, idx) => (
                  <QueueTrackRow
                    key={t.youtubeId || (t as any).id || (t as any)._id || idx}
                    track={t}
                    onPress={() => playTrack(t, queue)}
                  />
                ))}

                {/* Related / Recommended Tracks like YouTube Music */}
                {relatedTracks.length > 0 && (
                  <>
                    <View style={styles.relatedSubHeader}>
                      <Sparkles size={15} color={colors.primary} />
                      <Text style={styles.relatedSubTitle}>Similar & Recommended Next</Text>
                    </View>
                    {relatedTracks.slice(0, 4).map((t, idx) => (
                      <QueueTrackRow
                        key={`rel-${t.youtubeId || (t as any).id || idx}`}
                        track={t}
                        onPress={() => playTrack(t, [...queue, ...relatedTracks])}
                      />
                    ))}
                  </>
                )}

                {loadingRelated && relatedTracks.length === 0 && (
                  <View style={styles.queueLoadingBox}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.queueLoadingText}>Loading related tracks...</Text>
                  </View>
                )}
              </View>
            </ScrollView>
          ) : activeTab === 'queue' ? (
            /* Full Screen Queue Tab (YouTube Music Up Next Layout) */
            <ScrollView
              contentContainerStyle={styles.fullQueueScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Now Playing Header Section */}
              <View style={styles.queueGroupHeader}>
                <Text style={styles.queueGroupTitle}>Now Playing</Text>
              </View>
              <QueueTrackRow
                track={currentTrack}
                isActive={true}
                onPress={() => {}}
              />

              {/* Up Next in Current Playlist */}
              <View style={styles.queueGroupHeader}>
                <Text style={styles.queueGroupTitle}>
                  {upcomingQueueTracks.length > 0
                    ? `Up Next in Playlist (${upcomingQueueTracks.length})`
                    : 'Up Next'}
                </Text>
              </View>
              {upcomingQueueTracks.length > 0 ? (
                upcomingQueueTracks.map((t, idx) => (
                  <QueueTrackRow
                    key={t.youtubeId || (t as any).id || (t as any)._id || idx}
                    track={t}
                    onPress={() => playTrack(t, queue)}
                  />
                ))
              ) : (
                <Text style={styles.queueEmptyText}>End of playlist. Auto-mix will continue playing below.</Text>
              )}

              {/* Related / Auto-Mix Recommendations */}
              <View style={styles.queueGroupHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Radio size={16} color={colors.primary} />
                  <Text style={styles.queueGroupTitle}>
                    {`Similar & Auto-Mix (${relatedTracks.length})`}
                  </Text>
                </View>
              </View>
              {loadingRelated ? (
                <View style={styles.queueLoadingBox}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.queueLoadingText}>Loading auto-mix queue...</Text>
                </View>
              ) : relatedTracks.length > 0 ? (
                relatedTracks.map((t, idx) => (
                  <QueueTrackRow
                    key={`full-rel-${t.youtubeId || (t as any).id || idx}`}
                    track={t}
                    onPress={() => playTrack(t, [...queue, ...relatedTracks])}
                  />
                ))
              ) : (
                <Text style={styles.queueEmptyText}>No additional recommendations found.</Text>
              )}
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
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.full,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabButtonText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  tabButtonTextActive: {
    color: colors.textDark,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 50,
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
  // Up Next / Queue Section Styles (YouTube Music Layout)
  queueContainer: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderRadius: radii.xl,
    padding: 18,
    marginTop: 28,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  queueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  queueHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  queueSectionHeading: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  queueCountPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  queueCountText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  queueFullButton: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.full,
    backgroundColor: colors.primaryMuted,
  },
  queueFullButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    marginTop: 2,
  },
  queueRowActive: {
    backgroundColor: colors.primaryMuted,
  },
  queueThumbWrapper: {
    position: 'relative',
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  queueThumb: {
    width: '100%',
    height: '100%',
  },
  queueThumbFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueActiveOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 9, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  queueTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  queueTitleActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  queueArtist: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  queueDuration: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  relatedSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    marginBottom: 10,
    paddingHorizontal: 6,
  },
  relatedSubTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  queueLoadingBox: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  queueLoadingText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  // Full Queue Scroll View
  fullQueueScrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingBottom: 60,
  },
  queueGroupHeader: {
    marginTop: 20,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  queueGroupTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  queueEmptyText: {
    color: colors.textMuted,
    fontSize: 13,
    paddingHorizontal: 6,
    marginVertical: 8,
  },
  // Full Lyrics View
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
