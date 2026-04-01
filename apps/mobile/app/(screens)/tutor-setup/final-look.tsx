import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { PrimaryButton } from '../../../src/components';
import { useAuth } from '../../../src/contexts/AuthContext';
import { api } from '../../../src/api/client';
import type { ApiSuccessResponse } from '@studyhall/shared';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 5;

const DAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_DOW = [1, 2, 3, 4, 5, 6, 0];
const MINI_HOURS = [8, 10, 12, 14, 16, 18];

interface ProfileSubmitPayload {
  bio: string;
  education: string;
  photo_uri: string;
  subjects: string[];
  grades: string[];
  hourly_rate_cents: number;
  timezone: string;
  availability: Array<{ day_of_week: number; start_time: string; end_time: string }>;
}

export default function FinalLookScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Parse params
  const subjects: string[] = params.subjects ? JSON.parse(params.subjects) : [];
  const grades: string[] = params.grades ? JSON.parse(params.grades) : [];
  const availability: Array<{ day_of_week: number; start_time: string; end_time: string }> =
    params.availability ? JSON.parse(params.availability) : [];
  const hourlyRate = params.hourlyRate ? parseInt(params.hourlyRate, 10) : 0;
  const hasDegree = params.hasDegree === '1';
  const hasTeachingLicense = params.hasTeachingLicense === '1';
  const hasGovernmentId = params.hasGovernmentId === '1';
  const hasOtherCert = params.hasOtherCert === '1';

  // Build mini availability grid
  const slotSet = new Set<string>(
    availability.map((a) => {
      const h = parseInt(a.start_time.split(':')[0], 10);
      return `${a.day_of_week}-${h}`;
    })
  );

  const submitMutation = useMutation({
    mutationFn: async () => {
      const payload: ProfileSubmitPayload = {
        bio: params.bio ?? '',
        education: params.education ?? '',
        photo_uri: params.photoUri ?? '',
        subjects,
        grades,
        hourly_rate_cents: hourlyRate * 100,
        timezone: params.timezone ?? 'America/New_York',
        availability,
      };
      return api.post<ApiSuccessResponse<{ message: string }>>('/tutors/profile-setup', payload);
    },
    onSuccess: () => {
      router.replace('/(screens)/tutor-setup/submitted');
    },
    onError: (err: Error) => {
      Alert.alert('Submission Failed', err.message ?? 'Please try again.');
      setIsSubmitting(false);
    },
  });

  const handleSubmit = () => {
    setIsSubmitting(true);
    submitMutation.mutate();
  };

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

        <Text style={styles.title}>Final Look</Text>
        <Text style={styles.subtitle}>
          Preview your profile as parents will see it
        </Text>

        {/* Profile preview card */}
        <View style={styles.profileCard}>
          {/* Avatar + info */}
          <View style={styles.profileHeader}>
            <View style={styles.avatarWrap}>
              {params.photoUri ? (
                <Image source={{ uri: params.photoUri }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Ionicons name="person" size={32} color={theme.colors.textTertiary} />
                </View>
              )}
              {/* Pending badge */}
              <View style={styles.pendingBadge}>
                <Text style={styles.pendingBadgeText}>Pending</Text>
              </View>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>{user?.full_name ?? 'Your Name'}</Text>
              {params.education ? (
                <Text style={styles.profileEducation}>{params.education}</Text>
              ) : null}
              <Text style={styles.profileRate}>${hourlyRate}/hr</Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Subjects */}
          <View style={styles.previewSection}>
            <Text style={styles.previewSectionTitle}>Subjects</Text>
            <View style={styles.subjectChips}>
              {subjects.slice(0, 6).map((s) => (
                <View key={s} style={styles.subjectChip}>
                  <Text style={styles.subjectChipText}>{s}</Text>
                </View>
              ))}
              {subjects.length > 6 && (
                <View style={styles.subjectChip}>
                  <Text style={styles.subjectChipText}>+{subjects.length - 6}</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.divider} />

          {/* Credentials */}
          <View style={styles.previewSection}>
            <Text style={styles.previewSectionTitle}>Credentials</Text>
            {hasDegree && (
              <View style={styles.credentialRow}>
                <Ionicons name="school-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.credentialText}>University Degree — Under Review</Text>
              </View>
            )}
            {hasTeachingLicense && (
              <View style={styles.credentialRow}>
                <Ionicons name="ribbon-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.credentialText}>Teaching License — Under Review</Text>
              </View>
            )}
            {hasGovernmentId && (
              <View style={styles.credentialRow}>
                <Ionicons name="card-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.credentialText}>Government ID — Under Review</Text>
              </View>
            )}
            {hasOtherCert && (
              <View style={styles.credentialRow}>
                <Ionicons name="document-text-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.credentialText}>Other Certifications — Under Review</Text>
              </View>
            )}
          </View>

          <View style={styles.divider} />

          {/* Mini availability grid */}
          <View style={styles.previewSection}>
            <View style={styles.availabilityHeader}>
              <Text style={styles.previewSectionTitle}>Weekly Availability</Text>
              <TouchableOpacity onPress={() => router.back()}>
                <Text style={styles.adjustLink}>Adjust Schedule</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.miniGrid}>
              {/* Day headers */}
              <View style={styles.miniGridRow}>
                <View style={styles.miniTimeCell} />
                {DAY_HEADERS.map((d, idx) => (
                  <View key={idx} style={styles.miniDayHeader}>
                    <Text style={styles.miniDayText}>{d}</Text>
                  </View>
                ))}
              </View>
              {MINI_HOURS.map((hour) => (
                <View key={hour} style={styles.miniGridRow}>
                  <View style={styles.miniTimeCell}>
                    <Text style={styles.miniTimeText}>{hour > 12 ? `${hour - 12}p` : `${hour}a`}</Text>
                  </View>
                  {DAY_DOW.map((dow) => {
                    const active = slotSet.has(`${dow}-${hour}`);
                    return (
                      <View
                        key={dow}
                        style={[styles.miniCell, active ? styles.miniCellActive : styles.miniCellInactive]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.buttonWrapper}>
          <PrimaryButton
            label="Submit"
            onPress={handleSubmit}
            loading={isSubmitting || submitMutation.isPending}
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
  profileCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: theme.spacing['2xl'],
  },
  avatarWrap: {
    position: 'relative',
    marginRight: theme.spacing.lg,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  avatarPlaceholder: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBadge: {
    position: 'absolute',
    bottom: -4,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pendingBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: theme.colors.warning,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.pill,
    overflow: 'hidden',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
  },
  profileEducation: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  profileRate: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.divider,
    marginVertical: theme.spacing.lg,
  },
  previewSection: {
    marginBottom: theme.spacing.sm,
  },
  previewSectionTitle: {
    ...theme.typography.bodySmall,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  subjectChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  subjectChip: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.pill,
  },
  subjectChipText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  credentialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  credentialText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  availabilityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  adjustLink: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  miniGrid: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    overflow: 'hidden',
  },
  miniGridRow: {
    flexDirection: 'row',
  },
  miniTimeCell: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: theme.colors.divider,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  miniTimeText: {
    fontSize: 7,
    color: theme.colors.textTertiary,
  },
  miniDayHeader: {
    flex: 1,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: theme.colors.divider,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
    backgroundColor: theme.colors.divider,
  },
  miniDayText: {
    fontSize: 8,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  miniCell: {
    flex: 1,
    height: 20,
    borderRightWidth: 1,
    borderRightColor: theme.colors.divider,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  miniCellActive: {
    backgroundColor: theme.colors.primary,
    opacity: 0.7,
  },
  miniCellInactive: {
    backgroundColor: theme.colors.surface,
  },
  buttonWrapper: {
    marginTop: theme.spacing.sm,
  },
});
