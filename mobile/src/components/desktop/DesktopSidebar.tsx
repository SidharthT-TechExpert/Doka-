import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Linking,
  Platform,
  Image,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { DogaLogo } from '../DogaLogo';
import { usePlayerStore } from '../../store/playerStore';
import { DownloadService } from '../../services/downloadService';
import { MusicApi, PlaylistData } from '../../api/client';
import {
  Home,
  Search,
  Library,
  PlusCircle,
  Heart,
  ArrowDownCircle,
  Pin,
  Music,
  Smartphone,
  Download,
  ChevronRight,
  UploadCloud,
} from 'lucide-react-native';
import { colors, radii, typography } from '../../theme/theme';
import { APK_DOWNLOAD_URL } from '../../constants/appConfig';

interface DesktopSidebarProps {
  activeRoute?: string;
  activePlaylistId?: string;
  refreshKey?: number;
  onImportPress: () => void;
  onUploadPress?: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeRoute = 'Home',
  activePlaylistId,
  refreshKey = 0,
  onImportPress,
  onUploadPress,
}) => {
  const navigation = useNavigation<any>();
  const [playlists, setPlaylists] = useState<PlaylistData[]>(() => MusicApi.getCachedPlaylistsSync());
  const [downloadedCount, setDownloadedCount] = useState(() => DownloadService.getAllDownloadedTracks().length);
  const [uploadedCount, setUploadedCount] = useState(0);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);

  const loadPlaylists = useCallback(async (forceFresh = false) => {
    try {
      const [data, uploaded] = await Promise.all([
        MusicApi.getPlaylists(forceFresh),
        MusicApi.getUploadedTracks().catch(() => []),
      ]);
      setPlaylists(data);
      if (Array.isArray(uploaded)) setUploadedCount(uploaded.length);
    } catch {}
  }, []);

  useEffect(() => {
    loadPlaylists(refreshKey > 0);
    const unsubDownloads = DownloadService.subscribe(() => {
      setDownloadedCount(DownloadService.getAllDownloadedTracks().length);
    });
    const unsubPlaylists = MusicApi.subscribePlaylistsChanged(() => {
      loadPlaylists(true);
    });
    const unsubUploads = MusicApi.subscribeUploadedTracksChanged(() => {
      MusicApi.getUploadedTracks()
        .then((list) => setUploadedCount(list.length))
        .catch(() => {});
    });
    return () => {
      unsubDownloads();
      unsubPlaylists();
      unsubUploads();
    };
  }, [loadPlaylists, refreshKey]);

  const navTo = (tabName: string, screenName?: string, params?: any) => {
    try {
      if (screenName) {
        navigation.navigate(tabName, { screen: screenName, params });
      } else {
        navigation.navigate(tabName, params);
      }
    } catch (e) {
      console.warn('Sidebar nav error:', e);
    }
  };

  const isHomeActive = activeRoute === 'Home' && !activePlaylistId;
  const isSearchActive = activeRoute === 'Search' && !activePlaylistId;
  const isLibraryActive = activeRoute === 'Your Library' && !activePlaylistId;
  const isLikedActive = activePlaylistId === 'liked-songs';
  const isDownloadsActive = activePlaylistId === 'downloaded-tracks';
  const isUploadsActive = activePlaylistId === 'uploaded-tracks';

  return (
    <View style={styles.sidebar}>
      {/* Brand & Logo Header */}
      <View style={styles.brandContainer}>
        <View style={styles.logoRow}>
          <DogaLogo size={28} />
          <Text style={styles.brandTitle}>Doga</Text>
        </View>
        <View style={styles.badgePill}>
          <Text style={styles.badgeText}>100% AD-FREE</Text>
        </View>
      </View>

      {/* Main Navigation Items */}
      <View style={styles.navSection}>
        <TouchableOpacity
          style={[styles.navItem, isHomeActive && styles.navItemActive]}
          onPress={() => navTo('Home', 'HomeScreen')}
          activeOpacity={0.75}
        >
          <Home
            size={20}
            color={isHomeActive ? colors.primary : colors.textSecondary}
            strokeWidth={isHomeActive ? 2.5 : 2}
          />
          <Text style={[styles.navLabel, isHomeActive && styles.navLabelActive]}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, isSearchActive && styles.navItemActive]}
          onPress={() => navTo('Search', 'SearchScreen')}
          activeOpacity={0.75}
        >
          <Search
            size={20}
            color={isSearchActive ? colors.primary : colors.textSecondary}
            strokeWidth={isSearchActive ? 2.5 : 2}
          />
          <Text style={[styles.navLabel, isSearchActive && styles.navLabelActive]}>Search</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, isLibraryActive && styles.navItemActive]}
          onPress={() => navTo('Your Library', 'LibraryScreen')}
          activeOpacity={0.75}
        >
          <Library
            size={20}
            color={isLibraryActive ? colors.primary : colors.textSecondary}
            strokeWidth={isLibraryActive ? 2.5 : 2}
          />
          <Text style={[styles.navLabel, isLibraryActive && styles.navLabelActive]}>Your Library</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Actions: Import Playlist & Upload Song */}
      <View style={styles.quickActionRow}>
        <TouchableOpacity
          style={styles.importBtn}
          onPress={onImportPress}
          activeOpacity={0.8}
        >
          <PlusCircle size={16} color="#000000" />
          <Text style={styles.importBtnText}>Import</Text>
        </TouchableOpacity>

        {onUploadPress && (
          <TouchableOpacity
            style={styles.uploadBtn}
            onPress={onUploadPress}
            activeOpacity={0.8}
          >
            <UploadCloud size={16} color={colors.primary} />
            <Text style={styles.uploadBtnText}>Upload</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Special Collection Shortcuts */}
      <View style={styles.collectionSection}>
        {/* Liked Songs */}
        <TouchableOpacity
          style={[styles.collectionItem, isLikedActive && styles.collectionItemActive]}
          onPress={() => navTo('Home', 'PlaylistDetail', { playlistId: 'liked-songs' })}
          activeOpacity={0.75}
        >
          <View style={styles.likedIconBox}>
            <Heart size={16} color="#FFFFFF" fill="#FFFFFF" />
          </View>
          <View style={styles.collectionTextCol}>
            <Text style={[styles.collectionTitle, isLikedActive && styles.textActive]}>Liked Songs</Text>
            <Text style={styles.collectionSub}>{likedTrackIds.length} tracks</Text>
          </View>
        </TouchableOpacity>

        {/* Downloaded Music */}
        <TouchableOpacity
          style={[styles.collectionItem, isDownloadsActive && styles.collectionItemActive]}
          onPress={() => navTo('Home', 'PlaylistDetail', { playlistId: 'downloaded-tracks' })}
          activeOpacity={0.75}
        >
          <View style={styles.downloadIconBox}>
            <ArrowDownCircle size={17} color={colors.primary} strokeWidth={2.4} />
          </View>
          <View style={styles.collectionTextCol}>
            <Text style={[styles.collectionTitle, isDownloadsActive && styles.textActive]}>Downloaded Music</Text>
            <Text style={styles.collectionSub}>{downloadedCount} songs offline</Text>
          </View>
        </TouchableOpacity>

        {/* My Uploads */}
        <TouchableOpacity
          style={[styles.collectionItem, isUploadsActive && styles.collectionItemActive]}
          onPress={() => navTo('Home', 'PlaylistDetail', { playlistId: 'uploaded-tracks' })}
          activeOpacity={0.75}
        >
          <View style={styles.uploadIconBox}>
            <UploadCloud size={17} color="#38BDF8" strokeWidth={2.2} />
          </View>
          <View style={styles.collectionTextCol}>
            <Text style={[styles.collectionTitle, isUploadsActive && styles.textActive]}>My Uploads</Text>
            <Text style={styles.collectionSub}>{uploadedCount} tracks in DB</Text>
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.divider} />

      {/* User Playlists Scroll Section */}
      <View style={styles.playlistSectionHeader}>
        <Text style={styles.playlistSectionTitle}>PLAYLISTS</Text>
        <Text style={styles.playlistCount}>{playlists.length}</Text>
      </View>

      <ScrollView
        style={styles.playlistScroll}
        showsVerticalScrollIndicator={Platform.OS === 'web'}
        contentContainerStyle={styles.playlistScrollContent}
      >
        {playlists.map((pl) => {
          const isSelected = activePlaylistId === pl._id;
          const isPinned = DownloadService.isPinned(pl._id);
          return (
            <TouchableOpacity
              key={pl._id}
              style={[styles.playlistRow, isSelected && styles.playlistRowActive]}
              onPress={() => navTo('Home', 'PlaylistDetail', { playlistId: pl._id })}
              activeOpacity={0.75}
            >
              <View style={styles.playlistRowLeft}>
                {isPinned && <Pin size={12} color={colors.primary} fill={colors.primary} style={{ marginRight: 6 }} />}
                <Text
                  style={[styles.playlistRowText, isSelected && styles.playlistRowTextActive]}
                  numberOfLines={1}
                >
                  {pl.title}
                </Text>
              </View>
              <Text style={styles.playlistTracksCount}>
                {pl.trackCount || pl.tracks?.length || 0}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* ── Android App Download Banner ── */}
      <View style={styles.divider} />
      <TouchableOpacity
        style={styles.apkBanner}
        onPress={() => Linking.openURL(APK_DOWNLOAD_URL)}
        activeOpacity={0.85}
      >
        <View style={styles.apkBannerLeft}>
          <View style={styles.apkIconBox}>
            <Smartphone size={18} color={colors.primary} />
          </View>
          <View style={styles.apkTextCol}>
            <Text style={styles.apkTitle}>Get Android App</Text>
            <Text style={styles.apkSub}>Download free APK · v1.0</Text>
          </View>
        </View>
        <View style={styles.apkArrow}>
          <Download size={15} color={colors.primary} />
        </View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  sidebar: {
    width: 256,
    height: '100%',
    minHeight: 0,
    backgroundColor: '#050807',
    borderRightWidth: 1,
    borderRightColor: '#141D17',
    paddingTop: 20,
    paddingHorizontal: 14,
    display: 'flex',
    flexDirection: 'column',
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  badgePill: {
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.3)',
  },
  badgeText: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  navSection: {
    gap: 4,
    marginBottom: 16,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radii.md,
  },
  navItemActive: {
    backgroundColor: '#141D17',
  },
  navLabel: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  navLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  importBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 9,
    borderRadius: radii.full,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  importBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '700',
  },
  uploadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#121C16',
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.35)',
  },
  uploadBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  collectionSection: {
    gap: 6,
    marginBottom: 14,
  },
  collectionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radii.md,
  },
  collectionItemActive: {
    backgroundColor: '#141D17',
  },
  likedIconBox: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#5A3CE0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadIconBox: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: 'rgba(29, 185, 84, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
  },
  uploadIconBox: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
  },
  collectionTextCol: {
    flex: 1,
  },
  collectionTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  collectionSub: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  textActive: {
    color: colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: '#17201B',
    marginVertical: 10,
  },
  playlistSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  playlistSectionTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  playlistCount: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  playlistScroll: {
    flex: 1,
    minHeight: 0,
  },
  playlistScrollContent: {
    paddingBottom: 24,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radii.sm,
  },
  playlistRowActive: {
    backgroundColor: '#141D17',
  },
  playlistRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  playlistRowText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  playlistRowTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  playlistTracksCount: {
    color: colors.textMuted,
    fontSize: 11,
  },
  apkBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(29, 185, 84, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.22)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 10,
    marginBottom: 16,
  },
  apkBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  apkIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(29, 185, 84, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.25)',
  },
  apkTextCol: {
    flex: 1,
  },
  apkTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 1,
  },
  apkSub: {
    color: colors.textMuted,
    fontSize: 10,
  },
  apkArrow: {
    marginLeft: 6,
  },
});
