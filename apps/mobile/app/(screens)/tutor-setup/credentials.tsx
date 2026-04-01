import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { PrimaryButton } from '../../../src/components';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 4;

interface CredentialDoc {
  name: string;
  uri: string;
  size?: number;
}

interface DocumentRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  required: boolean;
  doc: CredentialDoc | null;
  onUpload: () => void;
  onRemove: () => void;
}

function DocumentRow({ icon, title, required, doc, onUpload, onRemove }: DocumentRowProps) {
  return (
    <View style={rowStyles.container}>
      <View style={rowStyles.iconWrap}>
        <Ionicons name={icon} size={22} color={theme.colors.primary} />
      </View>
      <View style={rowStyles.info}>
        <Text style={rowStyles.title}>
          {title}
          {required && <Text style={rowStyles.required}> *</Text>}
        </Text>
        {doc ? (
          <Text style={rowStyles.fileName} numberOfLines={1}>
            {doc.name}
          </Text>
        ) : null}
      </View>
      {doc ? (
        <TouchableOpacity onPress={onRemove} style={rowStyles.removeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close-circle" size={20} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      ) : (
        <TouchableOpacity onPress={onUpload} style={rowStyles.uploadBtn}>
          <Text style={rowStyles.uploadText}>
            {required ? '+ Upload Document' : '+ Add Optional'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const rowStyles = StyleSheet.create({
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
  title: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  required: {
    color: theme.colors.error,
  },
  fileName: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  uploadBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  uploadText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  removeBtn: {
    padding: theme.spacing.xs,
  },
});

export default function CredentialsScreen() {
  const params = useLocalSearchParams<Record<string, string>>();

  const [degree, setDegree] = useState<CredentialDoc | null>(null);
  const [teachingLicense, setTeachingLicense] = useState<CredentialDoc | null>(null);
  const [governmentId, setGovernmentId] = useState<CredentialDoc | null>(null);
  const [otherCert, setOtherCert] = useState<CredentialDoc | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pickDocument = async (
    setter: (doc: CredentialDoc | null) => void
  ) => {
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
      if (!result.canceled && result.assets.length > 0) {
        const asset = result.assets[0];
        const parts = asset.uri.split('/');
        setter({
          name: parts[parts.length - 1] ?? 'document',
          uri: asset.uri,
        });
      }
    } catch {
      Alert.alert('Error', 'Failed to pick document. Please try again.');
    }
  };

  const handleContinue = () => {
    if (!degree || !governmentId) {
      Alert.alert(
        'Required Documents',
        'Please upload your University Degree and Government Issued ID to continue.'
      );
      return;
    }
    setIsSubmitting(true);
    router.push({
      pathname: '/(screens)/tutor-setup/final-look',
      params: {
        ...params,
        hasDegree: degree ? '1' : '0',
        hasTeachingLicense: teachingLicense ? '1' : '0',
        hasGovernmentId: governmentId ? '1' : '0',
        hasOtherCert: otherCert ? '1' : '0',
      },
    });
    setIsSubmitting(false);
  };

  const canContinue = degree !== null && governmentId !== null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Progress bar */}
        <View style={styles.progressRow}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.progressSegment,
                i < CURRENT_STEP ? styles.progressActive : styles.progressInactive,
              ]}
            />
          ))}
        </View>
        <Text style={styles.stepLabel}>Step {CURRENT_STEP} of {TOTAL_STEPS}</Text>

        <Text style={styles.title}>Upload credentials</Text>
        <Text style={styles.subtitle}>
          Required for verification. Upload documents to confirm your qualifications.
        </Text>

        {/* Info banner */}
        <View style={styles.infoBanner}>
          <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.primary} />
          <Text style={styles.infoBannerText}>
            Documents are encrypted and used only for identity verification.
          </Text>
        </View>

        {/* Document rows */}
        <DocumentRow
          icon="school-outline"
          title="University Degree"
          required
          doc={degree}
          onUpload={() => pickDocument(setDegree)}
          onRemove={() => setDegree(null)}
        />

        <DocumentRow
          icon="ribbon-outline"
          title="Teaching License"
          required={false}
          doc={teachingLicense}
          onUpload={() => pickDocument(setTeachingLicense)}
          onRemove={() => setTeachingLicense(null)}
        />

        <DocumentRow
          icon="card-outline"
          title="Government Issued ID"
          required
          doc={governmentId}
          onUpload={() => pickDocument(setGovernmentId)}
          onRemove={() => setGovernmentId(null)}
        />

        <DocumentRow
          icon="document-text-outline"
          title="Other Certifications"
          required={false}
          doc={otherCert}
          onUpload={() => pickDocument(setOtherCert)}
          onRemove={() => setOtherCert(null)}
        />

        <View style={styles.buttonWrapper}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            disabled={!canContinue}
            loading={isSubmitting}
          />
        </View>
      </ScrollView>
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
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  progressRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: theme.borderRadius.pill,
  },
  progressActive: {
    backgroundColor: theme.colors.primary,
  },
  progressInactive: {
    backgroundColor: theme.colors.border,
  },
  stepLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xl,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['2xl'],
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
    gap: theme.spacing.sm,
  },
  infoBannerText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    flex: 1,
  },
  buttonWrapper: {
    marginTop: theme.spacing.md,
  },
});
