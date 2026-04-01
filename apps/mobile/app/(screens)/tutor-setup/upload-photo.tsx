import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Alert,
  Image,
  TextInput as RNTextInput,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { PrimaryButton, TextInput } from '../../../src/components';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 1;

export default function UploadPhotoScreen() {
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [education, setEducation] = useState('');
  const [bio, setBio] = useState('');
  const [bioFocused, setBioFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission required', 'Please allow access to your photo library.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets.length > 0) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const handleContinue = () => {
    setIsSubmitting(true);
    router.push({
      pathname: '/(screens)/tutor-setup/subjects',
      params: { education, bio, photoUri: photoUri ?? '' },
    });
    setIsSubmitting(false);
  };

  const canContinue = education.trim().length > 0 && bio.trim().length > 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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

        <Text style={styles.title}>Upload a Photo</Text>
        <Text style={styles.subtitle}>
          Complete your tutor profile to start teaching and connecting
        </Text>

        {/* Photo picker */}
        <View style={styles.photoSection}>
          <TouchableOpacity style={styles.photoCircle} onPress={handlePickPhoto} activeOpacity={0.8}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.photoImage} />
            ) : (
              <Ionicons name="person" size={48} color={theme.colors.textTertiary} />
            )}
            <View style={styles.cameraOverlay}>
              <Ionicons name="camera" size={14} color={theme.colors.surface} />
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={handlePickPhoto} style={styles.uploadLink}>
            <Text style={styles.uploadLinkText}>Upload Photo</Text>
          </TouchableOpacity>
        </View>

        {/* Education */}
        <TextInput
          label="Education"
          placeholder="e.g. B.S. Mathematics, University of Virginia"
          value={education}
          onChangeText={setEducation}
          autoCapitalize="words"
        />

        {/* Bio — multi-line */}
        <View style={styles.fieldContainer}>
          <Text style={styles.fieldLabel}>Work Facts</Text>
          <View
            style={[
              styles.textAreaWrapper,
              { borderColor: bioFocused ? theme.colors.primary : theme.colors.border },
            ]}
          >
            <RNTextInput
              style={styles.textArea}
              placeholder="Let us know about your qualifications, teaching philosophy, relevant experience..."
              placeholderTextColor={theme.colors.textTertiary}
              value={bio}
              onChangeText={setBio}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
              onFocus={() => setBioFocused(true)}
              onBlur={() => setBioFocused(false)}
            />
          </View>
        </View>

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
    marginBottom: theme.spacing['3xl'],
  },
  photoSection: {
    alignItems: 'center',
    marginBottom: theme.spacing['3xl'],
  },
  photoCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
    position: 'relative',
  },
  photoImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  cameraOverlay: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  uploadLink: {
    paddingVertical: theme.spacing.xs,
  },
  uploadLinkText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  fieldContainer: {
    marginBottom: theme.spacing.lg,
  },
  fieldLabel: {
    ...theme.typography.bodySmall,
    fontWeight: '500',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
  },
  textAreaWrapper: {
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    minHeight: 120,
  },
  textArea: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  buttonWrapper: {
    marginTop: theme.spacing['2xl'],
  },
});
