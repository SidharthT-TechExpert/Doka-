import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
} from 'react-native';
import { AlertCircle, Trash2 } from 'lucide-react-native';
import { colors, radii, spacing } from '../theme/theme';

interface DarkConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DarkConfirmModal: React.FC<DarkConfirmModalProps> = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDestructive = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.modalOverlay}>
        {/* Full-screen backdrop: clicking outside dismisses dialog immediately */}
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onCancel}
        />

        <View style={styles.dialogContainer}>
          <View
                style={[
                  styles.iconBox,
                  isDestructive ? styles.iconBoxDestructive : styles.iconBoxNormal,
                ]}
              >
                {isDestructive ? (
                  <Trash2 size={24} color="#FF4D4D" />
                ) : (
                  <AlertCircle size={24} color={colors.primary} />
                )}
              </View>

              <Text style={styles.title}>{title}</Text>
              <Text style={styles.message}>{message}</Text>

              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  activeOpacity={0.8}
                  onPress={onCancel}
                >
                  <Text style={styles.cancelText}>{cancelLabel}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.confirmButton,
                    isDestructive && styles.confirmButtonDestructive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => {
                    onCancel();
                    setTimeout(onConfirm, 150);
                  }}
                >
                  <Text
                    style={[
                      styles.confirmText,
                      isDestructive && styles.confirmTextDestructive,
                    ]}
                  >
                    {confirmLabel}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  dialogContainer: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#161A17',
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  iconBox: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  iconBoxDestructive: {
    backgroundColor: 'rgba(255, 77, 77, 0.12)',
  },
  iconBoxNormal: {
    backgroundColor: colors.primaryMuted,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  message: {
    color: colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  buttonRow: {
    flexDirection: 'row',
    width: '100%',
    gap: spacing.sm,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
  },
  cancelText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  confirmButtonDestructive: {
    backgroundColor: '#FF4D4D',
  },
  confirmText: {
    color: colors.textDark,
    fontSize: 14,
    fontWeight: '700',
  },
  confirmTextDestructive: {
    color: '#FFFFFF',
  },
});

