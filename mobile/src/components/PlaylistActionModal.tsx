import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Platform,
} from 'react-native';
import {
  ListPlus,
  Trash2,
  Share2,
  ArrowDownToLine,
  CheckCircle2,
  X,
  HardDrive,
  Heart,
  Music2,
} from 'lucide-react-native';
import { colors, radii, spacing } from '../theme/theme';

export interface PlaylistActionOption {
  id: string;
  label: string;
  icon: 'queue' | 'download' | 'share' | 'delete' | 'clear';
  isDestructive?: boolean;
  onPress: () => void;
}

interface PlaylistActionModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  iconType?: 'downloads' | 'liked' | 'playlist';
  options: PlaylistActionOption[];
  onClose: () => void;
}

export const PlaylistActionModal: React.FC<PlaylistActionModalProps> = ({
  visible,
  title,
  subtitle,
  iconType = 'playlist',
  options,
  onClose,
}) => {
  const renderHeaderIcon = () => {
    switch (iconType) {
      case 'downloads':
        return <HardDrive size={22} color={colors.primary} />;
      case 'liked':
        return <Heart size={22} color={colors.primary} fill={colors.primary} />;
      default:
        return <Music2 size={22} color={colors.primary} />;
    }
  };

  const renderOptionIcon = (type: PlaylistActionOption['icon'], destructive?: boolean) => {
    const iconColor = destructive ? '#FF4D4D' : colors.textPrimary;
    switch (type) {
      case 'queue':
        return <ListPlus size={20} color={iconColor} />;
      case 'download':
        return <ArrowDownToLine size={20} color={iconColor} />;
      case 'share':
        return <Share2 size={20} color={iconColor} />;
      case 'delete':
      case 'clear':
        return <Trash2 size={20} color="#FF4D4D" />;
      default:
        return null;
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        {/* Full-screen backdrop: clicking outside immediately dismisses modal */}
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.sheetContainer}>
          {/* Drag Handle */}
          <View style={styles.dragPill} />

              {/* Header */}
              <View style={styles.header}>
                <View style={styles.headerIconBox}>{renderHeaderIcon()}</View>
                <View style={styles.headerInfo}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  {subtitle ? (
                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={onClose}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <X size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {/* Options List */}
              <View style={styles.optionsList}>
                {options.map((opt) => (
                  <TouchableOpacity
                    key={opt.id}
                    style={styles.optionRow}
                    activeOpacity={0.7}
                    onPress={() => {
                      onClose();
                      // Slight delay so sheet dismisses smoothly before action executes
                      setTimeout(() => {
                        opt.onPress();
                      }, 150);
                    }}
                  >
                    <View
                      style={[
                        styles.optionIconBox,
                        opt.isDestructive && styles.optionIconBoxDestructive,
                      ]}
                    >
                      {renderOptionIcon(opt.icon, opt.isDestructive)}
                    </View>
                    <Text
                      style={[
                        styles.optionLabel,
                        opt.isDestructive && styles.optionLabelDestructive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Cancel Button */}
              <TouchableOpacity
                style={styles.cancelButton}
                activeOpacity={0.8}
                onPress={onClose}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
    paddingHorizontal: Platform.OS === 'web' ? 20 : 0,
  },
  sheetContainer: {
    backgroundColor: '#141715',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderBottomLeftRadius: Platform.OS === 'web' ? radii.xl : 0,
    borderBottomRightRadius: Platform.OS === 'web' ? radii.xl : 0,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 460 : undefined,
    paddingTop: 8,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  dragPill: {
    width: 36,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radii.full,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: spacing.sm,
  },
  headerIconBox: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  headerInfo: {
    flex: 1,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  closeBtn: {
    padding: spacing.xs,
  },
  optionsList: {
    paddingVertical: spacing.xs,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  optionIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  optionIconBoxDestructive: {
    backgroundColor: 'rgba(255, 77, 77, 0.1)',
  },
  optionLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  optionLabelDestructive: {
    color: '#FF4D4D',
  },
  cancelButton: {
    marginTop: spacing.md,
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
