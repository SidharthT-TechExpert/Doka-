import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { DesktopSidebar } from './DesktopSidebar';
import { DesktopPlayerBar } from './DesktopPlayerBar';
import { ImportPlaylistModal } from '../ImportPlaylistModal';
import { UploadTrackModal } from '../UploadTrackModal';
import { MusicApi, PlaylistData } from '../../api/client';
import { colors } from '../../theme/theme';

interface DesktopShellProps {
  children: React.ReactNode;
  activeRoute?: string;
  activePlaylistId?: string;
  onImportSuccess?: (playlist: PlaylistData) => void;
}

export const DesktopShell: React.FC<DesktopShellProps> = ({
  children,
  activeRoute,
  activePlaylistId,
  onImportSuccess,
}) => {
  const [showImportModal, setShowImportModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);

  return (
    <View style={styles.shell}>
      <View style={styles.mainRow}>
        <DesktopSidebar
          activeRoute={activeRoute}
          activePlaylistId={activePlaylistId}
          refreshKey={sidebarRefreshKey}
          onImportPress={() => setShowImportModal(true)}
          onUploadPress={() => setShowUploadModal(true)}
        />
        <View style={styles.contentContainer}>
          {children}
        </View>
      </View>

      {/* Persistent Bottom Desktop Player Bar */}
      <DesktopPlayerBar />

      {/* Shared Global Import Modal */}
      <ImportPlaylistModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={(newPlaylist) => {
          setShowImportModal(false);
          MusicApi.invalidatePlaylistsCache();
          setSidebarRefreshKey((k) => k + 1);
          onImportSuccess?.(newPlaylist);
        }}
      />

      {/* Shared Global Upload Song / Video Modal */}
      <UploadTrackModal
        visible={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        defaultPlaylistId={activePlaylistId}
        onSuccess={() => {
          setShowUploadModal(false);
          MusicApi.invalidatePlaylistsCache();
          setSidebarRefreshKey((k) => k + 1);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    minHeight: 0,
    height: '100%',
    width: '100%',
    backgroundColor: colors.bgPrimary,
    flexDirection: 'column',
    overflow: 'hidden',
  },
  mainRow: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  contentContainer: {
    flex: 1,
    minHeight: 0,
    height: '100%',
    backgroundColor: colors.bgPrimary,
    overflow: 'hidden',
  },
});
