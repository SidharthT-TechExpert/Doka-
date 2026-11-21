import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { X, DownloadCloud } from 'lucide-react-native';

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

  const handleImport = async () => {
    if (!url.trim()) {
      Alert.alert('Empty Input', 'Please paste a YouTube or YouTube Music playlist link or ID.');
      return;
    }

    setLoading(true);
    try {
      const playlist = await MusicApi.importPlaylist(url.trim());
      setUrl('');
      onSuccess(playlist);
      onClose();
    } catch (err: any) {
      Alert.alert(
        'Import Failed',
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
            <Text style={styles.title}>Import YouTube Playlist</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <X size={22} color="#B3B3B3" />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Paste a YouTube or YouTube Music playlist link to extract all songs ad-free and save to MongoDB.
          </Text>

          <TextInput
            style={styles.input}
            placeholder="e.g. https://music.youtube.com/...&list=PLJaGUvJk-Zpg"
            placeholderTextColor="#777"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <TouchableOpacity
            style={[styles.importButton, loading && styles.disabledButton]}
            onPress={handleImport}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#000000" />
            ) : (
              <>
                <DownloadCloud size={20} color="#000000" style={{ marginRight: 8 }} />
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
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#282828',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    padding: 4,
  },
  subtitle: {
    color: '#B3B3B3',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginBottom: 20,
  },
  input: {
    backgroundColor: '#181818',
    color: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#3E3E3E',
    marginBottom: 20,
  },
  importButton: {
    backgroundColor: '#1DB954',
    borderRadius: 24,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
  importButtonText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '700',
  },
});
