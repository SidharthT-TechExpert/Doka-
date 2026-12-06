import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import { MusicApi, PlaylistData, TrackData } from '../api/client';
import { X, UploadCloud, Film, Music, CheckCircle2 } from 'lucide-react-native';
import { colors, radii, typography } from '../theme/theme';

interface UploadTrackModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (track: TrackData, targetPlaylistId?: string) => void;
  defaultPlaylistId?: string;
}

interface PickedMediaFile {
  rawFile: any;
  name: string;
  size: number;
  mimeType: string;
  durationSec?: number;
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // Matches Nginx 50MB limit

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDurationLabel(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function titleFromFilename(filename: string): string {
  return (filename || '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

async function detectWebMediaDuration(file: File): Promise<number | undefined> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return undefined;
  return new Promise((resolve) => {
    const isVideo = file.type?.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name);
    const el = document.createElement(isVideo ? 'video' : 'audio');
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const finish = (dur?: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      el.removeAttribute('src');
      el.load?.();
      resolve(dur);
    };

    const timer = setTimeout(() => finish(undefined), 3500);

    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      const d = Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration) : undefined;
      finish(d);
    };
    el.onerror = () => {
      clearTimeout(timer);
      finish(undefined);
    };
    el.src = objectUrl;
  });
}

export const UploadTrackModal: React.FC<UploadTrackModalProps> = ({
  visible,
  onClose,
  onSuccess,
  defaultPlaylistId,
}) => {
  const [pickedFile, setPickedFile] = useState<PickedMediaFile | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [playlists, setPlaylists] = useState<PlaylistData[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const webInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setProgressPct(0);
    setSelectedPlaylistId(
      defaultPlaylistId &&
        defaultPlaylistId !== 'uploaded-tracks' &&
        defaultPlaylistId !== 'liked-songs' &&
        defaultPlaylistId !== 'downloaded-tracks'
        ? defaultPlaylistId
        : '',
    );

    MusicApi.getPlaylists()
      .then((list) => {
        if (Array.isArray(list)) setPlaylists(list);
      })
      .catch(() => {});
  }, [visible, defaultPlaylistId]);

  const handleWebFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMsg(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg(`File is too large (${formatFileSize(file.size)}). Maximum allowed size is 50 MB.`);
      return;
    }

    const detectedDur = await detectWebMediaDuration(file);
    setPickedFile({
      rawFile: file,
      name: file.name,
      size: file.size,
      mimeType: file.type || 'audio/mpeg',
      durationSec: detectedDur,
    });

    if (!title.trim()) {
      setTitle(titleFromFilename(file.name));
    }
  };

  const handlePickFilePress = async () => {
    setErrorMsg(null);
    if (Platform.OS === 'web') {
      webInputRef.current?.click();
      return;
    }

    // Native iOS / Android: use DocumentPicker dynamically if linked in binary
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const DocPicker = require('expo-document-picker');
      if (DocPicker?.getDocumentAsync) {
        const res = await DocPicker.getDocumentAsync({
          type: ['audio/*', 'video/*'],
          copyToCacheDirectory: true,
        });
        if (!res.canceled && res.assets && res.assets[0]) {
          const asset = res.assets[0];
          if (asset.size && asset.size > MAX_UPLOAD_BYTES) {
            setErrorMsg(`File is too large (${formatFileSize(asset.size)}). Maximum is 50 MB.`);
            return;
          }
          setPickedFile({
            rawFile: asset,
            name: asset.name || 'song.mp3',
            size: asset.size || 0,
            mimeType: asset.mimeType || 'audio/mpeg',
          });
          if (!title.trim() && asset.name) {
            setTitle(titleFromFilename(asset.name));
          }
        }
        return;
      }
    } catch {
      // Dynamic require not present in binary
    }

    setErrorMsg('Native file picker is not included in this APK build. Upload songs from Doga Web or rebuild the app with expo-document-picker.');
  };

  const resetForm = () => {
    setPickedFile(null);
    setTitle('');
    setArtist('');
    setProgressPct(0);
    setErrorMsg(null);
  };

  const handleClose = () => {
    if (uploading) return;
    resetForm();
    onClose();
  };

  const handleUpload = async () => {
    setErrorMsg(null);
    if (!pickedFile) {
      setErrorMsg('Please select an audio or video file first.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Please enter a song title.');
      return;
    }

    setUploading(true);
    setProgressPct(5);
    try {
      const savedTrack = await MusicApi.uploadTrack({
        file: pickedFile.rawFile,
        fileName: pickedFile.name,
        mimeType: pickedFile.mimeType,
        title: title.trim(),
        artist: artist.trim() || undefined,
        duration: pickedFile.durationSec,
        playlistId: selectedPlaylistId || undefined,
        onProgress: (pct) => setProgressPct(pct),
      });

      const targetPl = selectedPlaylistId || undefined;
      resetForm();
      onSuccess?.(savedTrack, targetPl);
      onClose();
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.message || err.message || 'Upload failed. Please check the file and try again.',
      );
    } finally {
      setUploading(false);
    }
  };

  const isVideoFile =
    pickedFile?.mimeType?.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|m4v)$/i.test(pickedFile?.name || '');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Upload Song / Video</Text>
            <TouchableOpacity
              onPress={handleClose}
              style={styles.closeButton}
              disabled={uploading}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Upload an audio or video song (MP3, MP4, M4A, WAV, WebM up to 50 MB) and store it permanently in the database.
          </Text>

          {/* Hidden HTML input on Web */}
          {Platform.OS === 'web' && (
            <input
              ref={webInputRef}
              type="file"
              accept="audio/*,video/*,.mp3,.m4a,.mp4,.wav,.aac,.ogg,.flac,.webm,.mov,.mkv"
              style={{ display: 'none' }}
              onChange={(e: any) => {
                const f = e?.target?.files?.[0];
                handleWebFileSelected(f);
                if (e?.target) e.target.value = '';
              }}
            />
          )}

          {/* File Selector Dropzone */}
          <TouchableOpacity
            style={[styles.filePickerBox, pickedFile && styles.filePickerBoxSelected]}
            onPress={handlePickFilePress}
            disabled={uploading}
            activeOpacity={0.85}
          >
            <View style={styles.filePickerIcon}>
              {pickedFile ? (
                isVideoFile ? (
                  <Film size={22} color={colors.primary} />
                ) : (
                  <Music size={22} color={colors.primary} />
                )
              ) : (
                <UploadCloud size={22} color={colors.primary} />
              )}
            </View>
            <View style={styles.filePickerTextCol}>
              <Text style={styles.filePickerTitle} numberOfLines={1}>
                {pickedFile ? pickedFile.name : 'Choose audio or video file'}
              </Text>
              <Text style={styles.filePickerSub} numberOfLines={1}>
                {pickedFile
                  ? `${formatFileSize(pickedFile.size)}${
                      pickedFile.durationSec ? ` • ${formatDurationLabel(pickedFile.durationSec)}` : ''
                    } • Tap to change`
                  : 'Supports MP3, MP4 video songs, M4A, WAV, OGG, FLAC'}
              </Text>
            </View>
            {pickedFile && <CheckCircle2 size={18} color={colors.primary} />}
          </TouchableOpacity>

          {/* Song Title Input */}
          <Text style={styles.fieldLabel}>Song Title *</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter song name / title..."
            placeholderTextColor={colors.textMuted}
            value={title}
            onChangeText={(t) => {
              setTitle(t);
              if (errorMsg) setErrorMsg(null);
            }}
            editable={!uploading}
          />

          {/* Artist Input */}
          <Text style={styles.fieldLabel}>Artist (optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="Artist name (optional)..."
            placeholderTextColor={colors.textMuted}
            value={artist}
            onChangeText={setArtist}
            editable={!uploading}
          />

          {/* Optional Target Playlist Selector */}
          {playlists.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Also Add to Playlist (optional)</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.playlistChipsScroll}
                contentContainerStyle={styles.playlistChipsContent}
              >
                <TouchableOpacity
                  style={[styles.playlistChip, !selectedPlaylistId && styles.playlistChipActive]}
                  onPress={() => setSelectedPlaylistId('')}
                  disabled={uploading}
                >
                  <Text style={[styles.playlistChipText, !selectedPlaylistId && styles.playlistChipTextActive]}>
                    My Uploads Only
                  </Text>
                </TouchableOpacity>
                {playlists.map((pl) => {
                  const active = selectedPlaylistId === pl._id;
                  return (
                    <TouchableOpacity
                      key={pl._id}
                      style={[styles.playlistChip, active && styles.playlistChipActive]}
                      onPress={() => setSelectedPlaylistId(pl._id)}
                      disabled={uploading}
                    >
                      <Text
                        style={[styles.playlistChipText, active && styles.playlistChipTextActive]}
                        numberOfLines={1}
                      >
                        {pl.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          )}

          {/* Upload progress bar */}
          {uploading && (
            <View style={styles.progressContainer}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.max(8, progressPct)}%` }]} />
              </View>
              <Text style={styles.progressText}>
                {progressPct >= 99 ? 'Saving to MongoDB...' : `Uploading... ${progressPct}%`}
              </Text>
            </View>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <TouchableOpacity
            style={[styles.uploadButton, uploading && styles.disabledButton]}
            onPress={handleUpload}
            disabled={uploading}
            activeOpacity={0.88}
          >
            {uploading ? (
              <ActivityIndicator color={colors.textDark} />
            ) : (
              <>
                <UploadCloud size={19} color={colors.textDark} style={{ marginRight: 8 }} />
                <Text style={styles.uploadButtonText}>Upload & Save Song</Text>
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
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.xl,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    ...typography.h2,
    fontSize: 20,
  },
  closeButton: {
    padding: 4,
    backgroundColor: colors.bgHighlight,
    borderRadius: radii.full,
  },
  subtitle: {
    ...typography.caption,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  filePickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderLight,
    borderRadius: radii.md,
    padding: 14,
    marginBottom: 14,
  },
  filePickerBoxSelected: {
    borderStyle: 'solid',
    borderColor: colors.primary,
    backgroundColor: 'rgba(29, 185, 84, 0.08)',
  },
  filePickerIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: 'rgba(29, 185, 84, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filePickerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  filePickerTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  filePickerSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  fieldLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.bgPrimary,
    color: colors.textPrimary,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 12,
  },
  playlistChipsScroll: {
    marginBottom: 14,
    maxHeight: 38,
  },
  playlistChipsContent: {
    gap: 8,
    alignItems: 'center',
  },
  playlistChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderLight,
    maxWidth: 170,
  },
  playlistChipActive: {
    backgroundColor: 'rgba(29, 185, 84, 0.16)',
    borderColor: colors.primary,
  },
  playlistChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  playlistChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  progressContainer: {
    marginBottom: 12,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bgPrimary,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  progressText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    marginBottom: 12,
    fontWeight: '500',
  },
  uploadButton: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  disabledButton: {
    opacity: 0.7,
  },
  uploadButtonText: {
    color: colors.textDark,
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 0.2,
  },
});
