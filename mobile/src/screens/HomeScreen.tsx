import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  StatusBar,
  Platform,
  useWindowDimensions,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { HomeSkeleton } from '../components/HomeSkeleton';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { usePlayerStore, getTrackIdentifier } from '../store/playerStore';
import { DownloadService } from '../services/downloadService';
import { DogaLogo } from '../components/DogaLogo';
import { getTrackArtworkCandidates, needsLetterboxCrop, upscaleArtworkUrl } from '../utils/artwork';
import {
  PlusCircle,
  Sparkles,
  Music,
  Play,
  Pause,
  Flame,
  Heart,
  ArrowDownCircle,
  WifiOff,
  RefreshCw,
  Smartphone,
  Download,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const FILTER_PILLS = ['All', 'Music', 'Relax', 'Energize', 'Malayalam', 'Workout', 'Party'];
const APK_DOWNLOAD_URL = 'https://expo.dev/artifacts/eas/VHja3uZQbiafyAp9gd2KqfoII0WjTbK4NI3EVchfxQ0.apk';

const CATEGORY_QUERIES: Record<string, string> = {
  Music: 'trending indian music audio hits',
  Relax: 'chill lofi soft romantic melody songs',
  Energize: 'high energy mass hype anthem songs',
  Malayalam: 'malayalam superhit songs',
  Workout: 'gym workout motivation pump bass songs',
  Party: 'party dance club dj hit songs',
};

// Smart keyword-based category classifier (works even for non-English titles)
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Relax: [
    'lofi', 'chill', 'calm', 'peaceful', 'sleep', 'meditation', 'soft', 'slow', 'acoustic', 'gentle',
    'soulful', 'instrumental', 'ambient', 'sad', 'love', 'romantic', 'melody', 'flute', 'piano',
    'ballad', 'rain', 'night', 'raat', 'kadhal', 'unplugged', 'cover', 'paasam', 'thozha', 'lullaby',
  ],
  Energize: [
    'mass', 'beast', 'power', 'hunter', 'fight', 'fire', 'storm', 'thunder', 'rush', 'battle',
    'tum tum', 'pushpa', 'intro', 'title track', 'bgm', 'theme', 'anthem', 'fierce', 'beast mode',
    'blockbuster', 'raw', 'intense', 'banger', 'vikram', 'leo', 'kgf', 'salaar', 'jailer', 'rage',
  ],
  Malayalam: [
    'malayalam', 'mollywood', 'kerala', 'oru', 'njan', 'enthan', 'ennum', 'minnal', 'thattathin',
    'premam', 'uyare', 'lucifer', 'mohanlal', 'dulquer', 'fahadh', 'vineeth', 'alphonse',
    'shaan rahman', 'sushin shyam', 'aavesham', 'illuminati',
  ],
  Workout: [
    'workout', 'gym', 'training', 'fitness', 'pump', 'sweat', 'run', 'running', 'sprint',
    'cardio', 'beast', 'power', 'lift', 'motivation', 'energy', 'drive', 'hustle', 'grind',
    'arabic kuthu', 'kuthu', 'gaana', 'dance', 'mass', 'beats', 'drop', 'bass',
  ],
  Party: [
    'party', 'dance', 'disco', 'club', 'dj', 'remix', 'beat', 'groove', 'funk', 'hip-hop',
    'rap', 'swag', 'celebrate', 'fiesta', 'jukebox', 'neon', 'night', 'floor',
    'kuthu', 'gaana', 'tapori', 'chartbuster', 'viral', 'trend', 'reel',
  ],
};

const matchesCategory = (item: { title?: string; artist?: string; description?: string }, pill: string): boolean => {
  const kws = CATEGORY_KEYWORDS[pill];
  if (!kws) return true;
  const hay = `${item.title || ''} ${item.artist || ''} ${item.description || ''}`.toLowerCase();
  return kws.some((kw) => hay.includes(kw));
};

const formatPlaybackClock = (ms: number): string => {
  if (!ms || isNaN(ms) || ms < 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

// High-Resolution Artwork Image with automatic fallback cascade and 0ms web compatibility
const UpscaledTrackImage: React.FC<{ track: TrackData; targetSize?: number; style: any }> = React.memo(
  ({ track, targetSize = 544, style }) => {
    const [errLevel, setErrLevel] = useState(0);
    const tId = getTrackIdentifier(track);
    const localUri = DownloadService.getLocalArtworkUri(tId);
    const candidates = useMemo(
      () => getTrackArtworkCandidates(track, targetSize, localUri),
      [track, targetSize, localUri],
    );

    useEffect(() => {
      setErrLevel(0);
    }, [tId]);

    const uri = candidates.length > 0 ? candidates[Math.min(errLevel, candidates.length - 1)] : null;
    if (!uri) {
      return (
        <View style={[style, styles.gridFallback]}>
          <Music size={24} color={colors.textSecondary} />
        </View>
      );
    }

    const cropBars = needsLetterboxCrop(uri);
    const source = Platform.OS === 'web' ? { uri } : { uri, cache: 'force-cache' as const };

    return (
      <Image
        key={uri}
        source={source}
        style={[style, cropBars && { transform: [{ scale: 1.34 }] }]}
        resizeMode="cover"
        onError={() => setErrLevel((prev) => prev + 1)}
      />
    );
  },
);

// Isolated Continue Listening / Now Playing Hero Strip on Main Page (re-renders smoothly on progress ticks)
const ContinueListeningCard: React.FC<{ fallbackTrack?: TrackData | null; isDesktop: boolean }> = React.memo(
  ({ fallbackTrack, isDesktop }) => {
    const currentTrack = usePlayerStore((s) => s.currentTrack);
    const isPlaying = usePlayerStore((s) => s.isPlaying);
    const isLoading = usePlayerStore((s) => s.isLoading);
    const positionMs = usePlayerStore((s) => s.positionMs);
    const durationMs = usePlayerStore((s) => s.durationMs);
    const recentTracks = usePlayerStore((s) => s.recentTracks);
    const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
    const playTrack = usePlayerStore((s) => s.playTrack);
    const setFullScreen = usePlayerStore((s) => s.setFullScreen);

    const activeTrack = currentTrack || recentTracks[0] || fallbackTrack || null;
    if (!activeTrack) return null;

    const isRestoredCurrent = !!currentTrack && getTrackIdentifier(currentTrack) === getTrackIdentifier(activeTrack);
    const totalMs = isRestoredCurrent && durationMs > 0
      ? durationMs
      : activeTrack.duration
      ? activeTrack.duration * 1000
      : 0;
    const posMs = isRestoredCurrent ? Math.max(0, positionMs || 0) : 0;
    const progressPct = totalMs > 0 ? Math.min(100, Math.max(0, (posMs / totalMs) * 100)) : 0;

    const timeLabel = isRestoredCurrent && posMs > 0
      ? `${formatPlaybackClock(posMs)} / ${totalMs > 0 ? formatPlaybackClock(totalMs) : (activeTrack.durationFormatted || '0:00')}`
      : activeTrack.durationFormatted || (totalMs > 0 ? formatPlaybackClock(totalMs) : '');

    const handleCardPress = () => {
      if (isRestoredCurrent) {
        setFullScreen(true);
      } else {
        playTrack(activeTrack, recentTracks.length > 0 ? recentTracks : [activeTrack]);
      }
    };

    const handlePlayBtn = () => {
      if (isRestoredCurrent) {
        togglePlayPause();
      } else {
        playTrack(activeTrack, recentTracks.length > 0 ? recentTracks : [activeTrack]);
      }
    };

    return (
      <TouchableOpacity
        style={[styles.resumeCard, isDesktop && styles.desktopResumeCard]}
        activeOpacity={0.86}
        onPress={handleCardPress}
      >
        <View style={styles.resumeLeft}>
          <View style={styles.resumeThumbWrapper}>
            <UpscaledTrackImage track={activeTrack} targetSize={544} style={styles.resumeThumb} />
          </View>
          <View style={styles.resumeMeta}>
            <View style={styles.resumeBadgeRow}>
              <View style={[styles.resumeBadgeDot, isPlaying && styles.resumeBadgeDotLive]} />
              <Text style={styles.resumeBadgeText}>
                {isPlaying ? 'NOW PLAYING' : isRestoredCurrent && posMs > 0 ? 'CONTINUE LISTENING' : 'PLAYED BEFORE'}
              </Text>
              {timeLabel ? (
                <View style={styles.resumeTimePill}>
                  <Clock size={10} color={colors.primary} />
                  <Text style={styles.resumeTimeText}>{timeLabel}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.resumeTitle} numberOfLines={1}>
              {activeTrack.title}
            </Text>
            <Text style={styles.resumeArtist} numberOfLines={1}>
              {activeTrack.artist || 'Doga Pure Audio'}
            </Text>
            {isRestoredCurrent && totalMs > 0 && (
              <View style={styles.resumeProgressTrack}>
                <View style={[styles.resumeProgressFill, { width: `${progressPct}%` }]} />
              </View>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={styles.resumePlayBtn}
          onPress={handlePlayBtn}
          activeOpacity={0.85}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          {isLoading && isRestoredCurrent ? (
            <ActivityIndicator size="small" color="#000000" />
          ) : isPlaying && isRestoredCurrent ? (
            <Pause size={18} color="#000000" fill="#000000" />
          ) : (
            <Play size={18} color="#000000" fill="#000000" style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    );
  },
);

export const HomeScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const isWideDesktop = Platform.OS === 'web' && width >= 1024;

  const initialPlaylists = MusicApi.getCachedPlaylistsSync();
  const initialTopTracks = MusicApi.getCachedTopTracksSync();
  const initialHistory = MusicApi.getCachedRecentHistorySync();

  const [playlists, setPlaylists] = useState<PlaylistData[]>(initialPlaylists);
  const [topTracks, setTopTracks] = useState<TrackData[]>(initialTopTracks);
  const [recentHistory, setRecentHistory] = useState<TrackData[]>(initialHistory);
  const [categoryTracksMap, setCategoryTracksMap] = useState<Record<string, TrackData[]>>(() => {
    const initialMap: Record<string, TrackData[]> = {};
    for (const [pill, query] of Object.entries(CATEGORY_QUERIES)) {
      const cached = MusicApi.getCachedSearchSync(query);
      if (cached && cached.length > 0) initialMap[pill] = cached;
    }
    return initialMap;
  });
  const [loadingCategory, setLoadingCategory] = useState(false);
  const [selectedPill, setSelectedPill] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(initialTopTracks.length === 0);
  const [showImportModal, setShowImportModal] = useState(false);
  const [downloadedCount, setDownloadedCount] = useState(() => DownloadService.getAllDownloadedTracks().length);
  const [isOffline, setIsOffline] = useState(false);
  const [pinnedPlaylistIds, setPinnedPlaylistIds] = useState<string[]>(() => DownloadService.getPinnedPlaylistIds());

  const carouselRef = useRef<ScrollView>(null);
  const carouselScrollX = useRef(0);

  // Selective store subscriptions to avoid full re-renders on every progress tick
  const playTrack = usePlayerStore((s) => s.playTrack);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const localRecentTracks = usePlayerStore((s) => s.recentTracks);

  useEffect(() => {
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    DownloadService.init().then(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });

    const unsubscribe = DownloadService.subscribe(() => {
      setPinnedPlaylistIds(DownloadService.getPinnedPlaylistIds());
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });
    return unsubscribe;
  }, []);

  // Pinned playlists get 1st priority, and category-matched playlists sort to top when a category is chosen
  const sortedPlaylists = useMemo(() => {
    return [...playlists].sort((a, b) => {
      if (selectedPill !== 'All' && selectedPill !== 'Music') {
        const aCat = matchesCategory(a, selectedPill) ? 1 : 0;
        const bCat = matchesCategory(b, selectedPill) ? 1 : 0;
        if (aCat !== bCat) return bCat - aCat;
      }
      const aPinned = DownloadService.isPinned(a._id) ? 1 : 0;
      const bPinned = DownloadService.isPinned(b._id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return 0;
    });
  }, [playlists, pinnedPlaylistIds, selectedPill]);

  const loadData = useCallback(async (isRefresh = false) => {
    setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    try {
      const [plist, tracks, history] = await Promise.all([
        MusicApi.getPlaylists(isRefresh),
        MusicApi.getTopTracks(isRefresh),
        MusicApi.getRecentHistory(15),
      ]);
      setPlaylists(plist);
      setTopTracks(tracks);
      if (history && history.length > 0) {
        setRecentHistory(history);
      }
      setIsOffline(false);
    } catch (err) {
      console.warn('Load home error:', err);
      setIsOffline(true);
    } finally {
      setLoadingInitial(false);
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData(true);
    setRefreshing(false);
  }, [loadData]);

  const handleSelectPill = useCallback(async (pill: string) => {
    setSelectedPill(pill);
    if (pill === 'All') return;
    if (categoryTracksMap[pill]?.length) return;

    const query = CATEGORY_QUERIES[pill];
    if (!query) return;

    setLoadingCategory(true);
    try {
      const results = await MusicApi.search(query);
      if (Array.isArray(results) && results.length > 0) {
        setCategoryTracksMap((prev) => ({ ...prev, [pill]: results }));
      }
    } catch (err) {
      console.warn('Category fetch error:', err);
    } finally {
      setLoadingCategory(false);
    }
  }, [categoryTracksMap]);

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Deduplicate & combine category-matched tracks + fetched category results
  const filteredTracks = useMemo(() => {
    const offline = DownloadService.getAllDownloadedTracks();
    const basePool = topTracks.length > 0 ? topTracks : offline;

    if (selectedPill === 'All') return basePool;

    const remoteCat = categoryTracksMap[selectedPill] || [];
    const localMatched = [...basePool, ...localRecentTracks, ...recentHistory].filter((t) =>
      matchesCategory(t, selectedPill),
    );

    const combined = [...localMatched, ...remoteCat];
    const seen = new Set<string>();
    const deduped: TrackData[] = [];
    for (const t of combined) {
      const id = getTrackIdentifier(t);
      if (id && !seen.has(id)) {
        seen.add(id);
        deduped.push(t);
      }
    }
    return deduped.length > 0 ? deduped : basePool;
  }, [topTracks, selectedPill, categoryTracksMap, localRecentTracks, recentHistory, downloadedCount]);

  const carouselTracks = useMemo(() => {
    if (selectedPill !== 'All' && categoryTracksMap[selectedPill]?.length) {
      return categoryTracksMap[selectedPill].slice(0, 12);
    }
    return (topTracks.length > 0 ? topTracks : recentHistory).slice(0, 12);
  }, [selectedPill, categoryTracksMap, topTracks, recentHistory]);

  const scrollCarousel = (direction: 'left' | 'right') => {
    const delta = direction === 'right' ? 520 : -520;
    const nextX = Math.max(0, carouselScrollX.current + delta);
    carouselScrollX.current = nextX;
    carouselRef.current?.scrollTo({ x: nextX, animated: true });
  };

  const renderTrackItem = useCallback(
    ({ item, index }: { item: TrackData; index: number }) => (
      <View style={isWideDesktop ? styles.desktopTrackColItem : undefined}>
        <TrackItem
          track={item}
          index={index}
          queue={filteredTracks.length > 0 ? filteredTracks : topTracks}
        />
      </View>
    ),
    [filteredTracks, topTracks, isWideDesktop],
  );

  const keyExtractor = useCallback(
    (item: TrackData, index: number) => item.youtubeId || (item as any).id || (item as any)._id || String(index),
    [],
  );

  const resumeFallbackTrack = recentHistory[0] || topTracks[0] || null;

  const renderHeader = useMemo(() => {
    return (
      <View>
        {/* Offline Banner when no connection */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <View style={styles.offlineIconBox}>
              <WifiOff size={16} color="#FFB800" />
            </View>
            <Text style={styles.offlineBannerText}>
              Offline Mode • Showing {downloadedCount} downloaded songs
            </Text>
            <TouchableOpacity style={styles.offlineRetryBtn} onPress={onRefresh}>
              <RefreshCw size={12} color={colors.primary} />
              <Text style={styles.offlineRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Greeting Top Section + Compact APK CTA on Desktop */}
        <View style={[styles.greetingContainer, isDesktop && styles.desktopGreetingRow]}>
          <View>
            <Text style={styles.greeting}>{getGreeting()}</Text>
            {isDesktop && (
              <Text style={styles.desktopSubGreeting}>Ad-free HD streaming & offline listening</Text>
            )}
          </View>

          {isDesktop && (
            <TouchableOpacity
              style={styles.desktopHeaderApkBtn}
              onPress={() => Linking.openURL(APK_DOWNLOAD_URL)}
              activeOpacity={0.85}
            >
              <Smartphone size={15} color={colors.primary} />
              <Text style={styles.desktopHeaderApkText}>Android APK</Text>
              <Download size={14} color={colors.primary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.pillsContainer, isDesktop && { paddingHorizontal: 24 }]}
        >
          {FILTER_PILLS.map((pill) => {
            const isSelected = selectedPill === pill;
            return (
              <TouchableOpacity
                key={pill}
                style={[styles.pill, isSelected && styles.pillActive]}
                onPress={() => handleSelectPill(pill)}
                delayPressIn={0}
                activeOpacity={0.8}
              >
                <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                  {pill}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Continue Listening / Last Played Song with Time */}
        <View style={isDesktop ? styles.desktopResumeWrapper : styles.mobileResumeWrapper}>
          <ContinueListeningCard fallbackTrack={resumeFallbackTrack} isDesktop={isDesktop} />
        </View>

        {/* 2, 3, or 4-Column Shortcut Cards (PINNED & CATEGORY PLAYLISTS FIRST) */}
        <View style={[styles.gridContainer, isDesktop && styles.desktopGridContainer]}>
          {/* Liked Songs Tile */}
          <TouchableOpacity
            style={[
              styles.gridItem,
              isDesktop && styles.desktopGridItem,
              isWideDesktop && styles.wideDesktopGridItem,
            ]}
            delayPressIn={0}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'liked-songs' })}
          >
            <View style={[styles.gridImage, styles.likedSongsBox]}>
              <Heart size={20} color="#FFFFFF" fill="#FFFFFF" />
            </View>
            <Text style={styles.gridText} numberOfLines={1}>
              Liked Songs ({likedTrackIds.length})
            </Text>
          </TouchableOpacity>

          {/* Downloaded Music Tile */}
          <TouchableOpacity
            style={[
              styles.gridItem,
              isDesktop && styles.desktopGridItem,
              isWideDesktop && styles.wideDesktopGridItem,
            ]}
            delayPressIn={0}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('PlaylistDetail', { playlistId: 'downloaded-tracks' })}
          >
            <View style={[styles.gridImage, styles.downloadedSongsBox]}>
              <ArrowDownCircle size={22} color={colors.primary} strokeWidth={2.4} />
            </View>
            <Text style={styles.gridText} numberOfLines={1}>
              Downloads ({downloadedCount})
            </Text>
          </TouchableOpacity>

          {/* User & Recent Playlists */}
          {sortedPlaylists.slice(0, isWideDesktop ? 6 : isDesktop ? 4 : 4).map((item) => {
            const isPinned = DownloadService.isPinned(item._id);
            const coverUri = upscaleArtworkUrl(item.coverUrl, 400);
            return (
              <TouchableOpacity
                key={item._id}
                style={[
                  styles.gridItem,
                  isDesktop && styles.desktopGridItem,
                  isWideDesktop && styles.wideDesktopGridItem,
                ]}
                delayPressIn={0}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('PlaylistDetail', { playlistId: item._id })}
              >
                {coverUri ? (
                  <Image
                    source={{ uri: coverUri, cache: 'force-cache' as const }}
                    style={styles.gridImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.gridImage, styles.gridFallback]}>
                    <Music size={20} color={colors.textSecondary} />
                  </View>
                )}
                <View style={styles.gridTextContainer}>
                  <Text style={styles.gridText} numberOfLines={2}>
                    {isPinned ? '📌 ' : ''}{item.title}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Horizontal Carousel: Trending & Quick Picks (or Active Category Highlights) */}
        {carouselTracks.length > 0 && (
          <View style={styles.carouselSection}>
            <View style={[styles.sectionHeader, isDesktop && { paddingHorizontal: 24 }]}>
              <View style={styles.sectionTitleRow}>
                <Flame size={19} color="#FF6B35" />
                <Text style={styles.sectionTitle}>
                  {selectedPill === 'All' ? 'Trending & Quick Picks' : `${selectedPill} Picks`}
                </Text>
              </View>
              <View style={styles.carouselControlsRight}>
                {isDesktop && (
                  <View style={styles.carouselArrowGroup}>
                    <TouchableOpacity
                      style={styles.carouselArrowBtn}
                      onPress={() => scrollCarousel('left')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={16} color={colors.textPrimary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.carouselArrowBtn}
                      onPress={() => scrollCarousel('right')}
                      activeOpacity={0.75}
                    >
                      <ChevronRight size={16} color={colors.textPrimary} />
                    </TouchableOpacity>
                  </View>
                )}
                {!isDesktop && <Text style={styles.sectionSub}>Top Plays</Text>}
              </View>
            </View>

            <ScrollView
              ref={carouselRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              onScroll={(e) => {
                carouselScrollX.current = e.nativeEvent.contentOffset.x;
              }}
              scrollEventThrottle={32}
              contentContainerStyle={[styles.carouselContainer, isDesktop && { paddingHorizontal: 24 }]}
            >
              {carouselTracks.map((track, idx) => (
                <TouchableOpacity
                  key={getTrackIdentifier(track) || idx}
                  style={[styles.carouselCard, isDesktop && styles.desktopCarouselCard]}
                  delayPressIn={0}
                  activeOpacity={0.85}
                  onPress={() => playTrack(track, carouselTracks)}
                >
                  <View style={[styles.cardImageWrapper, isDesktop && styles.desktopCardImageWrapper]}>
                    <UpscaledTrackImage track={track} targetSize={544} style={styles.cardImage} />
                    {track.durationFormatted ? (
                      <View style={styles.cardDurationBadge}>
                        <Text style={styles.cardDurationText}>{track.durationFormatted}</Text>
                      </View>
                    ) : null}
                    <View style={styles.quickPlayOverlay}>
                      <Play size={15} color={colors.textDark} fill={colors.textDark} style={{ marginLeft: 2 }} />
                    </View>
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text style={styles.cardArtist} numberOfLines={1}>
                    {track.artist || 'Doga Music'}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Featured / Filtered Songs Section Header */}
        <View style={[styles.sectionHeader, isDesktop && { paddingHorizontal: 24 }]}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>
              {isOffline
                ? 'Offline Music'
                : selectedPill === 'All'
                  ? 'Discover & Play'
                  : `${selectedPill} Songs`}
            </Text>
            {loadingCategory && (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: 8 }} />
            )}
          </View>
          <Text style={styles.songCountBadge}>{filteredTracks.length} tracks</Text>
        </View>
      </View>
    );
  }, [
    sortedPlaylists,
    likedTrackIds.length,
    downloadedCount,
    isOffline,
    selectedPill,
    loadingCategory,
    carouselTracks,
    filteredTracks.length,
    resumeFallbackTrack,
    isDesktop,
    isWideDesktop,
    navigation,
    playTrack,
    onRefresh,
    handleSelectPill,
  ]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />

      {/* STATIC TOP HEADER BAR (Mobile only) */}
      {!isDesktop && (
        <View style={styles.staticHeader}>
          <View style={styles.brandRow}>
            <View style={styles.brandIconWrapper}>
              <DogaLogo size={22} />
            </View>
            <Text style={styles.brandName}>Doga</Text>
            <View style={styles.adFreeBadge}>
              <Text style={styles.adFreeText}>100% AD-FREE</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.importButton}
            onPress={() => setShowImportModal(true)}
            delayPressIn={0}
            activeOpacity={0.8}
          >
            <PlusCircle size={18} color={colors.primary} />
            <Text style={styles.importButtonText}>Import</Text>
          </TouchableOpacity>
        </View>
      )}

      {loadingInitial && topTracks.length === 0 ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}>
          <HomeSkeleton />
        </ScrollView>
      ) : (
        <FlatList
          key={isWideDesktop ? 'home-2col' : 'home-1col'}
          numColumns={isWideDesktop ? 2 : 1}
          columnWrapperStyle={isWideDesktop ? styles.desktopTrackColumnWrapper : undefined}
          data={filteredTracks}
          renderItem={renderTrackItem}
          keyExtractor={keyExtractor}
          ListHeaderComponent={renderHeader}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}

      {/* Import Modal */}
      <ImportPlaylistModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={(newPlaylist) => {
          loadData();
          navigation.navigate('PlaylistDetail', { playlistId: newPlaylist._id });
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  staticHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 14,
    paddingBottom: 12,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    zIndex: 10,
  },
  greetingContainer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },
  desktopGreetingRow: {
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  desktopSubGreeting: {
    color: colors.textMuted,
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 2,
  },
  desktopHeaderApkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.35)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radii.full,
  },
  desktopHeaderApkText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  mobileResumeWrapper: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  desktopResumeWrapper: {
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  resumeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#121814',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
    borderRadius: radii.lg,
    padding: 10,
  },
  desktopResumeCard: {
    padding: 12,
    paddingHorizontal: 14,
    backgroundColor: '#101612',
  },
  resumeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
    marginRight: 12,
  },
  resumeThumbWrapper: {
    width: 52,
    height: 52,
    borderRadius: radii.sm + 2,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
  },
  resumeThumb: {
    width: '100%',
    height: '100%',
  },
  resumeMeta: {
    flex: 1,
  },
  resumeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  resumeBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textMuted,
  },
  resumeBadgeDotLive: {
    backgroundColor: colors.primary,
  },
  resumeBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  resumeTimePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.full,
    marginLeft: 4,
  },
  resumeTimeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  resumeTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  resumeArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  resumeProgressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginTop: 6,
    overflow: 'hidden',
  },
  resumeProgressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
  resumePlayBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  gridTextContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  brandIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    ...typography.brand,
  },
  adFreeBadge: {
    backgroundColor: colors.primaryMuted,
    borderColor: colors.borderActive,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  adFreeText: {
    color: colors.primary,
    ...typography.badge,
  },
  greeting: {
    ...typography.h1,
    fontSize: 24,
    marginTop: 2,
  },
  importButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgElevated,
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  importButtonText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  pillsContainer: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 8,
  },
  pill: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: radii.full,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  pillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: colors.textDark,
    fontWeight: '800',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
  },
  desktopGridContainer: {
    paddingHorizontal: 24,
    gap: 12,
  },
  gridItem: {
    width: '48.5%',
    backgroundColor: colors.bgCard,
    borderRadius: radii.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    height: 56,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  desktopGridItem: {
    width: '31.8%',
    minWidth: 200,
    maxWidth: 380,
    height: 60,
  },
  wideDesktopGridItem: {
    width: '23.8%',
    minWidth: 210,
    maxWidth: 340,
    height: 62,
  },
  desktopScrollContent: {
    paddingHorizontal: 28,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  gridImage: {
    width: 56,
    height: 56,
  },
  likedSongsBox: {
    backgroundColor: colors.likedPurple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadedSongsBox: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 184, 0, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 0, 0.25)',
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    gap: 8,
  },
  offlineIconBox: {
    width: 24,
    height: 24,
    borderRadius: radii.xs,
    backgroundColor: 'rgba(255, 184, 0, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBannerText: {
    color: '#FFB800',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  offlineRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: 'rgba(25, 198, 106, 0.12)',
  },
  offlineRetryText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  gridFallback: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    paddingHorizontal: 10,
    letterSpacing: -0.2,
  },
  carouselSection: {
    marginTop: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 22,
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    ...typography.h2,
  },
  sectionSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  songCountBadge: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  carouselContainer: {
    paddingHorizontal: 20,
    gap: 14,
  },
  carouselControlsRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  carouselArrowGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  carouselArrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carouselCard: {
    width: 140,
  },
  desktopCarouselCard: {
    width: 164,
  },
  cardImageWrapper: {
    position: 'relative',
    width: 140,
    height: 140,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  desktopCardImageWrapper: {
    width: 164,
    height: 164,
    borderRadius: radii.lg,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  cardDurationBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  cardDurationText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  desktopTrackColumnWrapper: {
    paddingHorizontal: 14,
    gap: 10,
  },
  desktopTrackColItem: {
    flex: 1,
    maxWidth: '50%',
  },
  quickPlayOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 4,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 8,
    letterSpacing: -0.2,
  },
  cardArtist: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '400',
  },
  apkDownloadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(29, 185, 84, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginTop: 20,
    marginHorizontal: 0,
  },
  apkBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  apkBannerIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  apkBannerText: {
    flex: 1,
  },
  apkBannerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 3,
  },
  apkBannerSub: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  apkBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    marginLeft: 16,
  },
  apkBannerBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
});
