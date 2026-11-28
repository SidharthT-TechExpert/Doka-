import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { usePlayerStore, getTrackIdentifier } from '../../store/playerStore';
import { useModalStore } from '../../store/modalStore';
import { DownloadService } from '../../services/downloadService';
import { getTrackArtworkCandidates, needsLetterboxCrop } from '../../utils/artwork';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Volume2,
  Volume1,
  VolumeX,
  Maximize2,
  Moon,
  Music,
  CheckCircle2,
} from 'lucide-react-native';
import { colors, radii, typography } from '../../theme/theme';

const formatTime = (ms: number) => {
  if (!ms || isNaN(ms) || ms < 0) return '0:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
};

export const DesktopPlayerBar: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    positionMs,
    durationMs,
    isShuffled,
    repeatMode,
    likedTrackIds,
    volume,
    isMuted,
    sleepTimerType,
    sleepTimerRemainingSeconds,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekTo,
    seekForward,
    seekBackward,
    toggleShuffle,
    toggleRepeat,
    toggleLike,
    setVolume,
    toggleMute,
    setFullScreen,
  } = usePlayerStore();

  const openTrackModal = useModalStore((s) => s.openTrackModal);

  const [imgErrorLevel, setImgErrorLevel] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekPreviewPos, setSeekPreviewPos] = useState<number | null>(null);

  const trackId = currentTrack ? getTrackIdentifier(currentTrack) : '';
  const isLiked = trackId ? likedTrackIds.includes(trackId) : false;
  const isDownloaded = trackId ? DownloadService.isDownloaded(trackId) : false;

  useEffect(() => {
    setImgErrorLevel(0);
  }, [trackId]);

  const localArt = DownloadService.getLocalArtworkUri(trackId);
  const artworkCandidates = React.useMemo(
    () => getTrackArtworkCandidates(currentTrack, 240, localArt),
    [currentTrack, localArt],
  );
  const artworkUri = artworkCandidates.length > 0
    ? artworkCandidates[Math.min(imgErrorLevel, artworkCandidates.length - 1)]
    : null;
  const cropLetterbox = needsLetterboxCrop(artworkUri);

  // Progress calculations
  const safeDur = Math.max(
    0,
    durationMs && !isNaN(durationMs) && isFinite(durationMs)
      ? durationMs
      : currentTrack?.duration
      ? currentTrack.duration * 1000
      : 0,
  );
  const safePos = isSeeking && seekPreviewPos !== null
    ? seekPreviewPos
    : Math.max(0, positionMs && !isNaN(positionMs) && isFinite(positionMs) ? positionMs : 0);

  const handleOpenSleepTimer = () => {
    if (currentTrack) {
      openTrackModal(currentTrack, undefined, undefined, 'sleep');
    }
  };

  const formatCountdown = (seconds: number | null) => {
    if (seconds === null) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <View style={styles.playerBar}>
      {/* Background hit target: clicking any non-control area in footer opens FullScreenPlayer */}
      <Pressable
        style={[
          StyleSheet.absoluteFill,
          { zIndex: 0 },
          Platform.OS === 'web' && currentTrack ? ({ cursor: 'pointer' } as any) : null,
        ]}
        onPress={() => {
          if (currentTrack) setFullScreen(true);
        }}
      />

      {/* 1. LEFT SECTION: Track Info & Artwork */}
      <View style={styles.leftSection} pointerEvents="box-none">
        {currentTrack ? (
          <>
            <View
              pointerEvents="none"
              style={[styles.artworkContainer, { overflow: 'hidden', borderRadius: 8 }]}
            >
              {artworkUri ? (
                <Image
                  key={`${trackId}-${artworkUri}`}
                  source={{ uri: artworkUri }}
                  style={[styles.artwork, cropLetterbox && { transform: [{ scale: 1.34 }] }]}
                  resizeMode="cover"
                  onError={() => setImgErrorLevel((p) => p + 1)}
                />
              ) : (
                <View style={styles.artworkFallback}>
                  <Music size={22} color={colors.textSecondary} />
                </View>
              )}
            </View>

            <View style={styles.trackDetails} pointerEvents="none">
              <Text style={styles.trackTitle} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <Text style={styles.trackArtist} numberOfLines={1}>
                {currentTrack.artist || 'Doga Pure Audio'}
              </Text>
            </View>

            {/* Like Heart Button */}
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => toggleLike(trackId)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Heart
                size={18}
                color={isLiked ? colors.primary : colors.textMuted}
                fill={isLiked ? colors.primary : 'transparent'}
              />
            </TouchableOpacity>

            {/* Downloaded Check Badge */}
            {isDownloaded && (
              <View style={styles.downloadBadge} pointerEvents="none">
                <CheckCircle2 size={15} color={colors.primary} />
              </View>
            )}
          </>
        ) : (
          <View style={styles.idleLeft} pointerEvents="none">
            <Music size={20} color={colors.textMuted} />
            <Text style={styles.idleText}>Select a track to start listening</Text>
          </View>
        )}
      </View>

      {/* 2. CENTER SECTION: Playback Controls & Scrubber */}
      <View style={styles.centerSection} pointerEvents="box-none">
        {/* Buttons Row */}
        <View style={styles.controlsRow}>
          {/* Shuffle */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={toggleShuffle}
            disabled={!currentTrack}
          >
            <Shuffle
              size={17}
              color={isShuffled ? colors.primary : colors.textMuted}
            />
            {isShuffled && <View style={styles.activeDot} />}
          </TouchableOpacity>

          {/* Previous Track */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={previousTrack}
            disabled={!currentTrack}
          >
            <SkipBack size={19} color={currentTrack ? colors.textPrimary : colors.textMuted} />
          </TouchableOpacity>

          {/* Seek -10s */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={() => seekBackward(10)}
            disabled={!currentTrack}
          >
            <RotateCcw size={16} color={currentTrack ? colors.textSecondary : colors.textMuted} />
          </TouchableOpacity>

          {/* Play / Pause Circular Button */}
          <TouchableOpacity
            style={[styles.playBtn, (!currentTrack || isLoading) && styles.playBtnDisabled]}
            onPress={() => {
              if (currentTrack && !isLoading) togglePlayPause();
            }}
            disabled={!currentTrack}
            activeOpacity={0.88}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="#000000" />
            ) : isPlaying ? (
              <Pause size={19} color="#000000" fill="#000000" />
            ) : (
              <Play size={19} color="#000000" fill="#000000" style={{ marginLeft: 2 }} />
            )}
          </TouchableOpacity>

          {/* Seek +10s */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={() => seekForward(10)}
            disabled={!currentTrack}
          >
            <RotateCw size={16} color={currentTrack ? colors.textSecondary : colors.textMuted} />
          </TouchableOpacity>

          {/* Next Track */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={() => nextTrack(true)}
            disabled={!currentTrack}
          >
            <SkipForward size={19} color={currentTrack ? colors.textPrimary : colors.textMuted} />
          </TouchableOpacity>

          {/* Repeat Mode */}
          <TouchableOpacity
            style={styles.controlIconBtn}
            onPress={toggleRepeat}
            disabled={!currentTrack}
          >
            {repeatMode === 'one' ? (
              <Repeat1 size={18} color={colors.primary} />
            ) : (
              <Repeat
                size={17}
                color={repeatMode === 'all' ? colors.primary : colors.textMuted}
              />
            )}
            {repeatMode !== 'off' && <View style={styles.activeDot} />}
          </TouchableOpacity>
        </View>

        {/* Scrubber Slider Row */}
        <View style={styles.scrubberRow} pointerEvents="box-none">
          <Text style={styles.timeLabel} pointerEvents="none">{formatTime(safePos)}</Text>

          <View style={styles.scrubberTrackContainer}>
            <Slider
              style={[
                styles.scrubberSlider,
                Platform.OS === 'web' && currentTrack && safeDur > 0
                  ? ({ cursor: 'pointer' } as any)
                  : null,
              ]}
              value={Math.min(safePos, safeDur > 0 ? safeDur : 1)}
              minimumValue={0}
              maximumValue={safeDur > 0 ? safeDur : 1}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor="#1E2821"
              thumbTintColor="#FFFFFF"
              tapToSeek={true}
              disabled={!currentTrack || safeDur <= 0}
              onSlidingStart={() => setIsSeeking(true)}
              onValueChange={(val) => {
                setIsSeeking(true);
                setSeekPreviewPos(val);
              }}
              onSlidingComplete={async (val) => {
                setIsSeeking(false);
                setSeekPreviewPos(null);
                await seekTo(val);
              }}
            />
          </View>

          <Text style={styles.timeLabel} pointerEvents="none">{formatTime(safeDur)}</Text>
        </View>
      </View>

      {/* 3. RIGHT SECTION: Sleep Timer, Volume, Fullscreen */}
      <View style={styles.rightSection} pointerEvents="box-none">
        {/* Sleep Timer Indicator / Stepper trigger */}
        <TouchableOpacity
          style={[styles.timerBtn, Boolean(sleepTimerType) && styles.timerBtnActive]}
          onPress={handleOpenSleepTimer}
          activeOpacity={0.8}
        >
          <Moon
            size={16}
            color={sleepTimerType ? colors.primary : colors.textMuted}
            fill={sleepTimerType ? colors.primary : 'transparent'}
          />
          {sleepTimerType === 'duration' && sleepTimerRemainingSeconds !== null ? (
            <Text style={styles.timerBadgeText}>
              {formatCountdown(sleepTimerRemainingSeconds)}
            </Text>
          ) : sleepTimerType === 'end_of_song' ? (
            <Text style={styles.timerBadgeText}>1 Song</Text>
          ) : null}
        </TouchableOpacity>

        {/* Volume Controls */}
        <View style={styles.volumeContainer}>
          <TouchableOpacity
            onPress={toggleMute}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {isMuted || volume === 0 ? (
              <VolumeX size={18} color={colors.textMuted} />
            ) : volume < 0.5 ? (
              <Volume1 size={18} color={colors.textSecondary} />
            ) : (
              <Volume2 size={18} color={colors.textSecondary} />
            )}
          </TouchableOpacity>

          <View style={styles.volumeTrackContainer}>
            <Slider
              style={[
                styles.volumeSlider,
                Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null,
              ]}
              value={isMuted ? 0 : volume}
              minimumValue={0}
              maximumValue={1}
              step={0.01}
              minimumTrackTintColor="#FFFFFF"
              maximumTrackTintColor="#1E2821"
              thumbTintColor="#FFFFFF"
              tapToSeek={true}
              onValueChange={(val) => setVolume(val)}
              onSlidingComplete={(val) => setVolume(val)}
            />
          </View>
        </View>

        {/* Fullscreen Expand */}
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setFullScreen(true)}
          disabled={!currentTrack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Maximize2 size={17} color={currentTrack ? colors.textSecondary : colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  playerBar: {
    height: 88,
    backgroundColor: '#070A08',
    borderTopWidth: 1,
    borderTopColor: '#141D17',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    zIndex: 1000,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 300,
    maxWidth: 340,
    zIndex: 1,
  },
  artworkContainer: {
    marginRight: 14,
  },
  artwork: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#1A211D',
  },
  artworkFallback: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#1A211D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackDetails: {
    flex: 1,
    marginRight: 10,
  },
  trackTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 3,
    letterSpacing: -0.1,
  },
  trackArtist: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  iconBtn: {
    padding: 6,
  },
  downloadBadge: {
    marginLeft: 6,
  },
  idleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  idleText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  centerSection: {
    flex: 1,
    maxWidth: 580,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    zIndex: 1,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginBottom: 8,
  },
  controlIconBtn: {
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
    shadowColor: '#1DB954',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  playBtnDisabled: {
    opacity: 0.5,
  },
  activeDot: {
    position: 'absolute',
    bottom: 0,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  scrubberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 10,
  },
  timeLabel: {
    color: '#6B7E73',
    fontSize: 11,
    fontWeight: '500',
    width: 36,
    textAlign: 'center',
  },
  scrubberTrackContainer: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  scrubberSlider: {
    width: '100%',
    height: 24,
  },
  rightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: 300,
    gap: 12,
    zIndex: 1,
  },
  timerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  timerBtnActive: {
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.3)',
  },
  timerBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  volumeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  volumeTrackContainer: {
    width: 96,
    height: 24,
    justifyContent: 'center',
  },
  volumeSlider: {
    width: '100%',
    height: 24,
  },
});
