import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { DesktopSidebar } from './DesktopSidebar';
import { DesktopPlayerBar } from './DesktopPlayerBar';
import { ImportPlaylistModal } from '../ImportPlaylistModal';
import { colors } from '../../theme/theme';

interface DesktopShellProps {
  children: React.ReactNode;
  activeRoute?: string;
  activePlaylistId?: string;
}

export const DesktopShell: React.FC<DesktopShellProps> = ({
  children,
  activeRoute,
  activePlaylistId,
}) => {
  const [showImportModal, setShowImportModal] = useState(false);

  return (
    <View style={styles.shell}>
      <View style={styles.mainRow}>
        <DesktopSidebar
          activeRoute={activeRoute}
          activePlaylistId={activePlaylistId}
          onImportPress={() => setShowImportModal(true)}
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
        onSuccess={() => setShowImportModal(false)}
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
