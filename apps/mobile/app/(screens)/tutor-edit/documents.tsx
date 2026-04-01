import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { PrimaryButton, BackButton } from '../../../src/components';
import { api } from '../../../src/api/client';
import type { ApiSuccessResponse, TutorCredential, TutorCredentialType } from '@studyhall/shared';

interface CredentialWithMeta extends TutorCredential {
  display_name: string;
  icon: keyof typeof Ionicons.glyphMap;
  status_label: string;
}

const CREDENTIAL_META: Record<TutorCredentialType, {
  display_name: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = {
  degree: { display_name: 'University Degree', icon: 'school-outline' },
  teaching_license: { display_name: 'Teaching License', icon: 'ribbon-outline' },
  state_id: { display_name: 'Government Issued ID', icon: 'card-outline' },
};

const UPLOAD_OPTIONS: Array<{ type: TutorCredentialType; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { type: 'degree', label: 'University Degree', icon: 'school-outline' },
  { type: 'teaching_license', label: 'Teaching License', icon: 'ribbon-outline' },
  { type: 'state_id', label: 'Government Issued ID', icon: 'card-outline' },
];

function CredentialItem({
  credential,
  onDelete,
}: {
  credential: CredentialWithMeta;
  onDelete: () => void;
}) {
  return (
    <View style={itemStyles.container}>
      <View style={itemStyles.iconWrap}>
        <Ionicons name={credential.icon} size={22} color={theme.colors.primary} />
      </View>
      <View style={itemStyles.info}>
        <Text style={itemStyles.name}>{credential.display_name}</Text>
        <View style={itemStyles.statusRow}>
          <View style={itemStyles.statusDot} />
          <Text style={itemStyles.statusText}>{credential.status_label}</Text>
        </View>
        <Text style={itemStyles.date}>
          Uploaded {new Date(credential.uploaded_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onDelete}
        style={itemStyles.deleteBtn}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
      </TouchableOpacity>
    </View>
  );
}

const itemStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.md,
  },
  info: {
    flex: 1,
  },
  name: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginBottom: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.warning,
  },
  statusText: {
    ...theme.typography.caption,
    color: theme.colors.warning,
    fontWeight: '500',
  },
  date: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  deleteBtn: {
    padding: theme.spacing.sm,
  },
});

export default function DocumentsScreen() {
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<TutorCredential | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['tutor-credentials'],
    queryFn: () => api.get<ApiSuccessResponse<{ credentials: TutorCredential[] }>>('/tutors/me/credentials'),
  });

  const credentials: CredentialWithMeta[] = (data?.data?.credentials ?? []).map((c) => ({
    ...c,
    display_name: CREDENTIAL_META[c.type]?.display_name ?? c.type,
    icon: CREDENTIAL_META[c.type]?.icon ?? 'document-outline',
    status_label: 'Under Review',
  }));

  const deleteMutation = useMutation({
    mutationFn: (credentialId: string) =>
      api.delete<ApiSuccessResponse<{ message: string }>>(`/tutors/me/credentials/${credentialId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tutor-credentials'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) => {
      Alert.alert('Delete Failed', err.message ?? 'Please try again.');
      setDeleteTarget(null);
    },
  });

  const handleUpload = async (type: TutorCredentialType) => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'Please allow access to your photo library.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.9,
      });
      if (result.canceled || !result.assets.length) return;

      setIsUploading(true);
      const asset = result.assets[0];
      const parts = asset.uri.split('/');
      const fileName = parts[parts.length - 1] ?? 'document.jpg';

      // Build FormData
      const formData = new FormData();
      formData.append('type', type);
      formData.append('file', {
        uri: asset.uri,
        name: fileName,
        type: asset.mimeType ?? 'image/jpeg',
      } as unknown as Blob);

      await api.request<ApiSuccessResponse<{ credential: TutorCredential }>>(
        '/tutors/me/credentials',
        {
          method: 'POST',
          body: formData,
          headers: { 'Content-Type': 'multipart/form-data' },
        }
      );
      queryClient.invalidateQueries({ queryKey: ['tutor-credentials'] });
    } catch {
      Alert.alert('Upload Failed', 'Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const existingTypes = new Set(credentials.map((c) => c.type));
  const uploadableTypes = UPLOAD_OPTIONS.filter((o) => !existingTypes.has(o.type));

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <BackButton onPress={() => router.back()} />

        <Text style={styles.title}>Documents</Text>
        <Text style={styles.subtitle}>
          Manage your verification documents
        </Text>

        {/* Uploaded documents */}
        {isLoading ? (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>Loading documents...</Text>
          </View>
        ) : credentials.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="document-outline" size={32} color={theme.colors.textTertiary} />
            <Text style={styles.emptyText}>No documents uploaded</Text>
            <Text style={styles.emptySubtext}>Upload your credentials below</Text>
          </View>
        ) : (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Uploaded Documents</Text>
            {credentials.map((cred) => (
              <CredentialItem
                key={cred.id}
                credential={cred}
                onDelete={() => setDeleteTarget(cred)}
              />
            ))}
          </View>
        )}

        {/* Upload new documents */}
        {uploadableTypes.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Upload Document</Text>
            {uploadableTypes.map((option) => (
              <TouchableOpacity
                key={option.type}
                style={styles.uploadRow}
                onPress={() => handleUpload(option.type)}
                disabled={isUploading}
                activeOpacity={0.8}
              >
                <View style={styles.uploadIconWrap}>
                  <Ionicons name={option.icon} size={20} color={theme.colors.primary} />
                </View>
                <Text style={styles.uploadLabel}>{option.label}</Text>
                <Ionicons name="cloud-upload-outline" size={20} color={theme.colors.primary} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {isUploading && (
          <View style={styles.uploadingBanner}>
            <Text style={styles.uploadingText}>Uploading document...</Text>
          </View>
        )}
      </ScrollView>

      {/* Delete confirmation modal */}
      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Ionicons name="trash-outline" size={32} color={theme.colors.error} />
            <Text style={styles.modalTitle}>Delete Document</Text>
            <Text style={styles.modalBody}>
              Are you sure you want to delete this document? You may need to re-upload it for verification.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setDeleteTarget(null)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalDeleteBtn}
                onPress={() => {
                  if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
                }}
                disabled={deleteMutation.isPending}
              >
                <Text style={styles.modalDeleteText}>
                  {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['4xl'],
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['3xl'],
  },
  section: {
    marginBottom: theme.spacing['2xl'],
  },
  sectionLabel: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: theme.spacing.md,
  },
  loadingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    marginBottom: theme.spacing['2xl'],
  },
  loadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textTertiary,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['3xl'],
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  emptyText: {
    ...theme.typography.body,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  emptySubtext: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.md,
  },
  uploadIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadLabel: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    flex: 1,
    fontWeight: '500',
  },
  uploadingBanner: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    alignItems: 'center',
  },
  uploadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['2xl'],
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing['3xl'],
    alignItems: 'center',
    width: '100%',
    gap: theme.spacing.md,
    ...theme.shadows.elevated,
  },
  modalTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  modalBody: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.md,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    ...theme.typography.button,
    color: theme.colors.textSecondary,
  },
  modalDeleteBtn: {
    flex: 1,
    height: 48,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
});
