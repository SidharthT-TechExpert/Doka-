import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Image,
  ScrollView,
  Share,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import {
  ListPlus,
  ListMusic,
  Share2,
  Radio,
  ListPlus as AddToQueueIcon,
  Heart,
  ArrowDownToLine,
  CheckCircle2,
  Moon,
  Trash2,
  ArrowUpToLine,
  ChevronRight,
  ChevronLeft,
  Plus,
  Music2,
  X,
  Check,
} from 'lucide-react-native';
import { TrackData, MusicApi, PlaylistData } from '../api/client';
import { usePlayerStore, getTrackIdentifier } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { colors, radii, spacing, typography } from '../theme/theme';

interface TrackActionModalProps {
  visible: boolean;
  track: TrackData | null;
  playlistId?: string; // If opened from a playlist screen
  onClose: () => void;
  onTrackRemovedFromPlaylist?: (trackId: string) => void;
}

type ModalView = 'main' | 'sleep' | 'playlist' | 'create_playlist';

export const TrackActionModal: React.FC<TrackActionModalProps> = ({
  visible,
  track,
  playlistId,
  onClose,
  onTrackRemovedFromPlaylist,
}) => {
  const {
    playNext,
    addToQueue,
    moveUpcomingTrackToTop,
    removeUpcomingTrack,
    startMix,
    toggleLike,
    likedTrackIds,
    sleepTimerType,
    sleepTimerRemainingSeconds,
    setSleepTimer,
    clearSleepTimer,
    setFullScreen,
  } = usePlayerStore();

  const [currentView, setCurrentView] = useState<ModalView>('main');
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [playlistTrackMap, setPlaylistTrackMap] = useState<Record<string, boolean>>({});
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState(false);

  const trackId = track ? getTrackIdentifier(track) : '';
  const isLiked = trackId ? likedTrackIds.includes(trackId) : false;
  const isDownloaded = trackId ? DownloadService.isDownloaded(trackId) : false;

  // Reset view when opened
  useEffect(() => {
    if (visible) {
      setCurrentView('main');
      setFeedbackMessage(null);
      setImgErr(false);
    }
  }, [visible, track]);

  // Load playlists when playlist view is opened
  useEffect(() => {
    if (visible && currentView === 'playlist') {
      loadPlaylists();
    }
  }, [visible, currentView]);

  const showFeedback = (msg: string) => {
    setFeedbackMessage(msg);
    setTimeout(() => {
      setFeedbackMessage(null);
      onClose();
    }, 1200);
  };

  const loadPlaylists = async () => {
    if (!track) return;
    try {
      setLoadingPlaylists(true);
      const data = await MusicApi.getPlaylists();
      setPlaylists(data);

      // Map which playlists contain this track
      const map: Record<string, boolean> = {};
      const targetYtId = track.youtubeId || (track as any).id || '';
      const targetMongoId = (track as any)._id ? String((track as any)._id) : '';

      data.forEach((p) => {
        const hasTrack = (p.tracks || []).some((t: any) => {
          if (!t) return false;
          if (typeof t === 'string') {
            return t === targetMongoId || t === targetYtId;
          }
          const tYt = t.youtubeId || t.id || '';
          const tMongo = t._id ? String(t._id) : '';
          return (
            (targetYtId && tYt === targetYtId) ||
            (targetMongoId && tMongo === targetMongoId) ||
            (targetYtId && tMongo === targetYtId)
          );
        });
        map[p._id] = hasTrack;
      });
      setPlaylistTrackMap(map);
    } catch (e) {
      console.warn('Failed to load playlists:', e);
    } finally {
      setLoadingPlaylists(false);
    }
  };

  if (!track) return null;

  const fallbackThumb = trackId ? `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg` : null;
  const thumbUri = imgErr && fallbackThumb ? fallbackThumb : (track.thumbnailUrl || fallbackThumb);

  // 1. Play Next Action
  const handlePlayNext = () => {
    playNext(track);
    showFeedback('Playing next in queue');
  };

  // 1b. Queue Contextual Actions: Move to Top & Remove from Queue
  const handleMoveToTop = () => {
    moveUpcomingTrackToTop(track);
    showFeedback('Moved to top of queue');
  };

  const handleRemoveFromQueue = () => {
    removeUpcomingTrack(track);
    showFeedback('Removed from queue');
  };

  // 2. Add to Queue Action
  const handleAddToQueue = () => {
    addToQueue(track);
    showFeedback('Added to queue');
  };

  // 3. Start Mix Action
  const handleStartMix = async () => {
    onClose();
    setFullScreen(true);
    await startMix(track);
  };

  // 4. Share Action
  const handleShare = async () => {
    try {
      const url = `https://youtu.be/${trackId}`;
      await Share.share({
        message: `Listen to "${track.title}" by ${track.artist || 'Doga'} on Doga Music: ${url}`,
        url,
      });
    } catch {}
  };

  // 5. Download Action
  const handleDownload = async () => {
    try {
      await DownloadService.downloadTrack(track);
      showFeedback('Saved for offline playback');
    } catch (e: any) {
      showFeedback(e.message || 'Download failed');
    }
  };

  // 6. Sleep Timer Selection
  const handleSelectSleepTimer = (type: 'duration' | 'end_of_song', minutes?: number) => {
    setSleepTimer(type, minutes);
    const label = type === 'end_of_song' ? 'at end of song' : `in ${minutes} minutes`;
    showFeedback(`Music will stop ${label}`);
  };

  const handleTurnOffSleepTimer = () => {
    clearSleepTimer();
    showFeedback('Sleep timer turned off');
  };

  // 7. Toggle Track in Playlist (Instant Optimistic Feedback)
  const handleTogglePlaylistTrack = async (playlist: PlaylistData) => {
    const isCurrentlyIn = !!playlistTrackMap[playlist._id];
    const nextState = !isCurrentlyIn;

    // 0ms optimistic UI toggle
    setPlaylistTrackMap((prev) => ({ ...prev, [playlist._id]: nextState }));
    setFeedbackMessage(nextState ? `Added to "${playlist.title}"` : `Removed from "${playlist.title}"`);

    try {
      if (isCurrentlyIn) {
        await MusicApi.removeTrackFromPlaylist(playlist._id, trackId);
      } else {
        await MusicApi.addTrackToPlaylist(playlist._id, trackId, {
          title: track.title,
          artist: track.artist,
          duration: track.duration,
          thumbnailUrl: track.thumbnailUrl,
        });
      }
      setTimeout(() => setFeedbackMessage(null), 1800);
    } catch (err: any) {
      // Revert state if failed
      setPlaylistTrackMap((prev) => ({ ...prev, [playlist._id]: isCurrentlyIn }));
      showFeedback('Playlist update failed');
    }
  };

  // 8. Create New Playlist and Add Current Track
  const handleCreateNewPlaylist = async () => {
    const title = newPlaylistTitle.trim();
    if (!title) {
      showFeedback('Please enter playlist name');
      return;
    }

    try {
      setCreatingPlaylist(true);
      const newPl = await MusicApi.createPlaylist(title);
      if (newPl?._id) {
        await MusicApi.addTrackToPlaylist(newPl._id, trackId);
        setNewPlaylistTitle('');
        setCurrentView('playlist');
        await loadPlaylists();
        showFeedback(`Created and added to "${title}"`);
      }
    } catch (err: any) {
      showFeedback('Could not create playlist');
    } finally {
      setCreatingPlaylist(false);
    }
  };

  // 9. Remove from Current Playlist (Contextual for Liked Songs, Downloaded, or Custom Playlist)
  const handleRemoveFromContextPlaylist = async () => {
    if (!playlistId || playlistId === 'queue') return;

    if (playlistId === 'liked-songs') {
      toggleLike(track);
      if (onTrackRemovedFromPlaylist) {
        onTrackRemovedFromPlaylist(trackId);
      }
      showFeedback('Removed from Liked Songs');
      return;
    }

    if (playlistId === 'downloaded-tracks') {
      await DownloadService.removeDownloadedTrack(trackId);
      if (onTrackRemovedFromPlaylist) {
        onTrackRemovedFromPlaylist(trackId);
      }
      showFeedback('Deleted offline song');
      return;
    }

    try {
      await MusicApi.removeTrackFromPlaylist(playlistId, trackId);
      if (onTrackRemovedFromPlaylist) {
        onTrackRemovedFromPlaylist(trackId);
      }
      showFeedback('Track removed from playlist');
    } catch (err: any) {
      showFeedback('Failed to remove track');
    }
  };

  // Render formatted sleep timer display
  const getSleepTimerLabel = () => {
    if (sleepTimerType === 'end_of_song') return 'End of song active';
    if (sleepTimerType === 'duration' && sleepTimerRemainingSeconds !== null) {
      const mins = Math.ceil(sleepTimerRemainingSeconds / 60);
      return `${mins} min remaining`;
    }
    return null;
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        {/* Full-screen backdrop touchable: touching outside dismisses the sheet immediately */}
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.sheetContainer}>
          {/* Top Drag Indicator */}
          <View style={styles.dragPill} />

              {/* Feedback Pill Banner */}
              {feedbackMessage && (
                <View style={styles.feedbackBanner}>
                  <CheckCircle2 size={16} color={colors.primary} />
                  <Text style={styles.feedbackBannerText}>{feedbackMessage}</Text>
                </View>
              )}

              {/* VIEW 1: MAIN OPTIONS (YouTube Music Layout) */}
              {currentView === 'main' && (
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetScroll}>
                  {/* Track Header */}
                  <View style={styles.trackHeader}>
                    <View style={styles.thumbWrapper}>
                      {thumbUri ? (
                        <Image source={{ uri: thumbUri }} style={styles.thumb} onError={() => setImgErr(true)} />
                      ) : (
                        <View style={styles.fallbackThumb}>
                          <Music2 size={18} color={colors.textMuted} />
                        </View>
                      )}
                    </View>
                    <View style={styles.headerInfo}>
                      <Text style={styles.headerTitle} numberOfLines={1}>
                        {track.title}
                      </Text>
                      <Text style={styles.headerArtist} numberOfLines={1}>
                        {track.artist || 'Doga Pure Audio'}
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                      <X size={20} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  {/* Top 3 Quick Action Buttons (Play next | Save to playlist | Share) */}
                  <View style={styles.quickActionsRow}>
                    <TouchableOpacity
                      style={styles.quickActionCard}
                      activeOpacity={0.75}
                      onPress={handlePlayNext}
                    >
                      <View style={styles.quickActionIconBox}>
                        <ListPlus size={22} color={colors.textPrimary} />
                      </View>
                      <Text style={styles.quickActionLabel}>Play next</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.quickActionCard}
                      activeOpacity={0.75}
                      onPress={() => setCurrentView('playlist')}
                    >
                      <View style={styles.quickActionIconBox}>
                        <ListMusic size={22} color={colors.textPrimary} />
                      </View>
                      <Text style={styles.quickActionLabel}>Save to playlist</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.quickActionCard}
                      activeOpacity={0.75}
                      onPress={handleShare}
                    >
                      <View style={styles.quickActionIconBox}>
                        <Share2 size={22} color={colors.textPrimary} />
                      </View>
                      <Text style={styles.quickActionLabel}>Share</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Divider */}
                  <View style={styles.menuDivider} />

                  {/* Menu Items List */}
                  <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleStartMix}>
                    <View style={styles.menuIconBox}>
                      <Radio size={22} color={colors.textPrimary} />
                    </View>
                    <Text style={styles.menuTitle}>Start mix</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleAddToQueue}>
                    <View style={styles.menuIconBox}>
                      <AddToQueueIcon size={22} color={colors.textPrimary} />
                    </View>
                    <Text style={styles.menuTitle}>Add to queue</Text>
                  </TouchableOpacity>

                  {/* Like button (hide if already in Liked Songs screen to avoid duplicate remove row) */}
                  {playlistId !== 'liked-songs' && (
                    <TouchableOpacity
                      style={styles.menuRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        toggleLike(track);
                        showFeedback(isLiked ? 'Removed from Liked Songs' : 'Saved to Liked Songs');
                      }}
                    >
                      <View style={styles.menuIconBox}>
                        <Heart
                          size={22}
                          color={isLiked ? colors.primary : colors.textPrimary}
                          fill={isLiked ? colors.primary : 'transparent'}
                        />
                      </View>
                      <Text style={styles.menuTitle}>
                        {isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Download button (hide if already in Downloaded Music screen to avoid duplicate delete row) */}
                  {playlistId !== 'downloaded-tracks' && (
                    <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleDownload}>
                      <View style={styles.menuIconBox}>
                        {isDownloaded ? (
                          <CheckCircle2 size={22} color={colors.primary} />
                        ) : (
                          <ArrowDownToLine size={22} color={colors.textPrimary} />
                        )}
                      </View>
                      <Text style={styles.menuTitle}>
                        {isDownloaded ? 'Downloaded (Offline ready)' : 'Download'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Sleep Timer Item */}
                  <TouchableOpacity
                    style={styles.menuRow}
                    activeOpacity={0.7}
                    onPress={() => setCurrentView('sleep')}
                  >
                    <View style={styles.menuIconBox}>
                      <Moon size={22} color={sleepTimerType ? colors.primary : colors.textPrimary} />
                    </View>
                    <View style={styles.menuTitleContainer}>
                      <Text style={styles.menuTitle}>Sleep timer</Text>
                      {getSleepTimerLabel() && (
                        <Text style={styles.menuBadgeText}>{getSleepTimerLabel()}</Text>
                      )}
                    </View>
                    <ChevronRight size={18} color={colors.textMuted} />
                  </TouchableOpacity>

                  {/* Queue Contextual Actions: Move to Top & Remove from Queue */}
                  {playlistId === 'queue' && (
                    <>
                      <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleMoveToTop}>
                        <View style={styles.menuIconBox}>
                          <ArrowUpToLine size={22} color={colors.primary} />
                        </View>
                        <Text style={[styles.menuTitle, { color: colors.primary }]}>Move to top of queue</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={handleRemoveFromQueue}>
                        <View style={styles.menuIconBox}>
                          <Trash2 size={22} color={colors.error || '#EF4444'} />
                        </View>
                        <Text style={[styles.menuTitle, { color: colors.error || '#EF4444' }]}>Remove from queue</Text>
                      </TouchableOpacity>
                    </>
                  )}

                  {/* Contextual Action for Current Page (Liked Songs / Downloaded / Custom Playlist) */}
                  {playlistId && playlistId !== 'queue' && (
                    <TouchableOpacity
                      style={styles.menuRow}
                      activeOpacity={0.7}
                      onPress={handleRemoveFromContextPlaylist}
                    >
                      <View style={styles.menuIconBox}>
                        <Trash2 size={22} color={colors.error || '#EF4444'} />
                      </View>
                      <Text style={[styles.menuTitle, { color: colors.error || '#EF4444' }]}>
                        {playlistId === 'liked-songs'
                          ? 'Remove from Liked Songs'
                          : playlistId === 'downloaded-tracks'
                          ? 'Delete offline download'
                          : 'Remove from playlist'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Cancel Button */}
                  <TouchableOpacity
                    style={styles.cancelButton}
                    activeOpacity={0.8}
                    onPress={onClose}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>
                </ScrollView>
              )}

              {/* VIEW 2: SLEEP TIMER (Matching YouTube Music Screenshot) */}
              {currentView === 'sleep' && (
                <View style={styles.subViewContainer}>
                  {/* Sub Header */}
                  <View style={styles.subHeader}>
                    <TouchableOpacity
                      style={styles.backButton}
                      onPress={() => setCurrentView('main')}
                    >
                      <ChevronLeft size={24} color={colors.textPrimary} />
                    </TouchableOpacity>
                    <View style={styles.subHeaderInfo}>
                      <Text style={styles.subHeaderSongTitle} numberOfLines={1}>
                        {track.title}
                      </Text>
                      <Text style={styles.subHeaderHeading}>Sleep timer</Text>
                    </View>
                    <View style={{ width: 24 }} />
                  </View>

                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sleepOptionsScroll}>
                    {/* Active Timer Indicator */}
                    {getSleepTimerLabel() && (
                      <View style={styles.activeTimerBanner}>
                        <Moon size={16} color={colors.primary} />
                        <Text style={styles.activeTimerBannerText}>
                          Currently set: {getSleepTimerLabel()}
                        </Text>
                      </View>
                    )}

                    <TouchableOpacity
                      style={styles.sleepOptionRow}
                      activeOpacity={0.7}
                      onPress={() => handleSelectSleepTimer('duration', 5)}
                    >
                      <Text style={styles.sleepOptionText}>5 minutes</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.sleepOptionRow}
                      activeOpacity={0.7}
                      onPress={() => handleSelectSleepTimer('duration', 15)}
                    >
                      <Text style={styles.sleepOptionText}>15 minutes</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.sleepOptionRow}
                      activeOpacity={0.7}
                      onPress={() => handleSelectSleepTimer('duration', 30)}
                    >
                      <Text style={styles.sleepOptionText}>30 minutes</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.sleepOptionRow}
                      activeOpacity={0.7}
                      onPress={() => handleSelectSleepTimer('duration', 60)}
                    >
                      <Text style={styles.sleepOptionText}>1 hour</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.sleepOptionRow}
                      activeOpacity={0.7}
                      onPress={() => handleSelectSleepTimer('end_of_song')}
                    >
                      <Text style={styles.sleepOptionText}>End of song</Text>
                    </TouchableOpacity>

                    {sleepTimerType && (
                      <TouchableOpacity
                        style={[styles.sleepOptionRow, styles.turnOffTimerRow]}
                        activeOpacity={0.7}
                        onPress={handleTurnOffSleepTimer}
                      >
                        <Text style={styles.turnOffTimerText}>Turn off timer</Text>
                      </TouchableOpacity>
                    )}
                  </ScrollView>
                </View>
              )}

              {/* VIEW 3: SAVE TO PLAYLIST MANAGEMENT */}
              {currentView === 'playlist' && (
                <View style={styles.subViewContainer}>
                  {/* Sub Header */}
                  <View style={styles.subHeader}>
                    <TouchableOpacity
                      style={styles.backButton}
                      onPress={() => setCurrentView('main')}
                    >
                      <ChevronLeft size={24} color={colors.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.subHeaderHeading}>Save to playlist</Text>
                    <TouchableOpacity
                      style={styles.newPlaylistTopBtn}
                      onPress={() => setCurrentView('create_playlist')}
                    >
                      <Plus size={20} color={colors.primary} />
                    </TouchableOpacity>
                  </View>

                  {/* Create New Playlist Quick Row */}
                  <TouchableOpacity
                    style={styles.createPlaylistTriggerRow}
                    activeOpacity={0.75}
                    onPress={() => setCurrentView('create_playlist')}
                  >
                    <View style={styles.createPlaylistIconBox}>
                      <Plus size={22} color={colors.primary} />
                    </View>
                    <Text style={styles.createPlaylistTriggerText}>New playlist</Text>
                  </TouchableOpacity>

                  {/* Playlists List */}
                  {loadingPlaylists ? (
                    <View style={styles.playlistLoadingContainer}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.playlistLoadingText}>Loading your playlists...</Text>
                    </View>
                  ) : playlists.length === 0 ? (
                    <View style={styles.playlistEmptyContainer}>
                      <Text style={styles.playlistEmptyText}>No custom playlists yet.</Text>
                      <TouchableOpacity
                        style={styles.emptyCreateBtn}
                        onPress={() => setCurrentView('create_playlist')}
                      >
                        <Text style={styles.emptyCreateBtnText}>Create Playlist</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.playlistScroll}>
                      {playlists.map((item) => {
                        const isIn = !!playlistTrackMap[item._id];
                        return (
                          <TouchableOpacity
                            key={item._id}
                            style={styles.playlistPickRow}
                            activeOpacity={0.75}
                            onPress={() => handleTogglePlaylistTrack(item)}
                          >
                            <View style={styles.playlistCoverBox}>
                              {item.coverUrl ? (
                                <Image source={{ uri: item.coverUrl }} style={styles.playlistCover} />
                              ) : (
                                <ListMusic size={20} color={colors.textMuted} />
                              )}
                            </View>
                            <View style={styles.playlistInfo}>
                              <Text style={styles.playlistName} numberOfLines={1}>
                                {item.title}
                              </Text>
                              <Text style={styles.playlistCount}>
                                {item.trackCount || (item.tracks ? item.tracks.length : 0)} songs
                              </Text>
                            </View>
                            <View style={[styles.checkCircle, isIn && styles.checkCircleActive]}>
                              {isIn && <Check size={14} color={colors.textDark} strokeWidth={3} />}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              )}

              {/* VIEW 4: CREATE PLAYLIST FORM */}
              {currentView === 'create_playlist' && (
                <View style={styles.subViewContainer}>
                  <View style={styles.subHeader}>
                    <TouchableOpacity
                      style={styles.backButton}
                      onPress={() => setCurrentView('playlist')}
                    >
                      <ChevronLeft size={24} color={colors.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.subHeaderHeading}>New playlist</Text>
                    <View style={{ width: 24 }} />
                  </View>

                  <View style={styles.formContainer}>
                    <Text style={styles.inputLabel}>Title</Text>
                    <TextInput
                      style={styles.textInput}
                      placeholder="My playlist #1"
                      placeholderTextColor={colors.textMuted}
                      value={newPlaylistTitle}
                      onChangeText={setNewPlaylistTitle}
                      autoFocus
                    />

                    <TouchableOpacity
                      style={[
                        styles.createSubmitButton,
                        (!newPlaylistTitle.trim() || creatingPlaylist) && styles.createSubmitButtonDisabled,
                      ]}
                      disabled={!newPlaylistTitle.trim() || creatingPlaylist}
                      onPress={handleCreateNewPlaylist}
                    >
                      {creatingPlaylist ? (
                        <ActivityIndicator size="small" color={colors.textDark} />
                      ) : (
                        <Text style={styles.createSubmitButtonText}>Create & Add Song</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#161A17',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: 10,
    paddingBottom: 36,
    maxHeight: '85%',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  dragPill: {
    width: 38,
    height: 4,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryMuted,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radii.md,
  },
  feedbackBannerText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  sheetScroll: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  trackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 14,
  },
  thumbWrapper: {
    width: 48,
    height: 48,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  fallbackThumb: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  headerArtist: {
    color: colors.textSecondary,
    fontSize: 12.5,
  },
  closeBtn: {
    padding: 6,
  },
  quickActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 16,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionIconBox: {
    marginBottom: 6,
  },
  quickActionLabel: {
    color: colors.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  menuDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    marginVertical: 4,
    marginBottom: 8,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 4,
  },
  menuIconBox: {
    width: 36,
    alignItems: 'flex-start',
  },
  menuTitleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 6,
  },
  menuTitle: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  menuBadgeText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  // Sub-views styling (Sleep timer & Playlist)
  subViewContainer: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    minHeight: 280,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  backButton: {
    padding: 4,
  },
  subHeaderInfo: {
    flex: 1,
    marginLeft: 10,
  },
  subHeaderSongTitle: {
    color: colors.textMuted,
    fontSize: 12,
  },
  subHeaderHeading: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  newPlaylistTopBtn: {
    padding: 6,
  },
  sleepOptionsScroll: {
    paddingTop: 8,
  },
  activeTimerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryMuted,
    padding: 12,
    borderRadius: radii.md,
    marginBottom: 12,
  },
  activeTimerBannerText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  sleepOptionRow: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  sleepOptionText: {
    color: colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '500',
  },
  turnOffTimerRow: {
    marginTop: 10,
    borderBottomWidth: 0,
  },
  turnOffTimerText: {
    color: colors.error || '#EF4444',
    fontSize: 15.5,
    fontWeight: '700',
  },
  // Playlist Management
  createPlaylistTriggerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 8,
  },
  createPlaylistIconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  createPlaylistTriggerText: {
    color: colors.primary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  playlistLoadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  playlistLoadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  playlistEmptyContainer: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  playlistEmptyText: {
    color: colors.textMuted,
    fontSize: 14,
    marginBottom: 12,
  },
  emptyCreateBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  emptyCreateBtnText: {
    color: colors.textDark,
    fontSize: 13,
    fontWeight: '700',
  },
  playlistScroll: {
    paddingBottom: 20,
  },
  playlistPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  playlistCoverBox: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistCover: {
    width: '100%',
    height: '100%',
  },
  playlistInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  playlistName: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  playlistCount: {
    color: colors.textMuted,
    fontSize: 12,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  // Form container
  formContainer: {
    paddingTop: 16,
  },
  inputLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: 16,
    color: colors.textPrimary,
    fontSize: 15,
    marginBottom: 24,
  },
  createSubmitButton: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radii.full,
    alignItems: 'center',
  },
  createSubmitButtonDisabled: {
    opacity: 0.5,
  },
  createSubmitButtonText: {
    color: colors.textDark,
    fontSize: 15,
    fontWeight: '800',
  },
  cancelButton: {
    marginTop: 14,
    marginBottom: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 13,
    borderRadius: radii.full,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: colors.textSecondary,
    fontSize: 14.5,
    fontWeight: '600',
  },
});
