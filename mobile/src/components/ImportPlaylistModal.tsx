import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { X, DownloadCloud } from 'lucide-react-native';
import { colors, radii, typography } from '../theme/theme';

interface ImportPlaylistModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (playlist: PlaylistData) => void;
}

export const ImportPlaylistModal: React.FC<ImportPlaylistModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImport = async () => {
    setErrorMsg(null);
    if (!url.trim()) {
      setErrorMsg('Please paste a Spotify or YouTube link.');
      return;
    }

    setLoading(true);
    try {
      const playlist = await MusicApi.importPlaylist(url.trim());
      setUrl('');
      setErrorMsg(null);
      onSuccess(playlist);
      onClose();
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.message || err.message || 'Could not import playlist. Check the URL.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Import Music</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Paste any Spotify or YouTube link (Playlist, Album, Track, or Mix) to stream ad-free in high fidelity.
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Paste Spotify or YouTube link..."
            placeholderTextColor={colors.textMuted}
            value={url}
            onChangeText={(t) => {
              setUrl(t);
              if (errorMsg) setErrorMsg(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {errorMsg ? (
            <Text style={styles.errorText}>{errorMsg}</Text>
          ) : null}

          <TouchableOpacity
            style={[styles.importButton, loading && styles.disabledButton]}
            onPress={handleImport}
            disabled={loading}
            activeOpacity={0.88}
          >
            {loading ? (
              <ActivityIndicator color={colors.textDark} />
            ) : (
              <>
                <DownloadCloud size={19} color={colors.textDark} style={{ marginRight: 8 }} />
                <Text style={styles.importButtonText}>Import & Stream</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.borderLight,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  closeButton: {
    padding: 4,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginBottom: 18,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.textPrimary,
    borderRadius: radii.md,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 14,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 20,
  },
  errorText: {
    color: '#FF4D4D',
    fontSize: 12.5,
    marginTop: -12,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  importButton: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  disabledButton: {
    opacity: 0.6,
  },
  importButtonText: {
    color: colors.textDark,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
