import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { BackButton, PrimaryButton } from '../../src/components';
import { tutorEndpoints } from '../../src/api/endpoints/tutors';

function formatRate(cents: number): string {
  return `$${Math.round(cents / 100)}`;
}

export default function TutorProfileScreen() {
  const router = useRouter();
  const { tutorId } = useLocalSearchParams<{ tutorId: string }>();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['tutor', tutorId],
    queryFn: () => tutorEndpoints.getById(tutorId),
    enabled: !!tutorId,
  });

  const tutor = data?.data;

  const handleBookSession = () => {
    router.push({
      pathname: '/(screens)/booking/student-select',
      params: {
        tutorId: tutor?.id,
        tutorName: tutor?.full_name,
      },
    });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !tutor) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.errorText}>Could not load tutor profile.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const subjects: string[] = tutor.subjects ?? [];
  const initial = tutor.full_name.charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Tutor Profile</Text>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero section */}
        <View style={styles.heroSection}>
          <View style={styles.avatarContainer}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitial}>{initial}</Text>
            </View>
            {/* Verified badge */}
            <View style={styles.verifiedBadge}>
              <Ionicons name="shield-checkmark" size={18} color={theme.colors.surface} />
            </View>
          </View>
          <Text style={styles.tutorName}>{tutor.full_name}</Text>
          {tutor.title ? (
            <Text style={styles.tutorTitle}>{tutor.title}</Text>
          ) : (
            <Text style={styles.tutorTitle}>Certified Academic Tutor</Text>
          )}

          {/* Rate box */}
          <View style={styles.rateBox}>
            <Text style={styles.rateLabel}>Starting from</Text>
            <Text style={styles.rateValue}>
              {formatRate(tutor.hourly_rate_cents)}/hr
            </Text>
          </View>

          {/* Rating */}
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={16} color="#F59E0B" />
            <Text style={styles.ratingText}>
              {tutor.rating.toFixed(1)}{' '}
              <Text style={styles.reviewCount}>
                ({tutor.review_count} reviews)
              </Text>
            </Text>
          </View>
        </View>

        {/* Bio */}
        {tutor.bio ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About</Text>
            <Text style={styles.bioText}>{tutor.bio}</Text>
          </View>
        ) : null}

        {/* Subjects & Pricing */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Subjects & Pricing</Text>
          <View style={styles.subjectPricingGrid}>
            {tutor.subject_rates && tutor.subject_rates.length > 0
              ? tutor.subject_rates.map((sr) => (
                  <View key={sr.subject} style={styles.subjectRateChip}>
                    <Text style={styles.subjectRateName}>
                      {sr.subject.toUpperCase()}
                    </Text>
                    <Text style={styles.subjectRatePrice}>
                      {formatRate(sr.rate_cents)}
                    </Text>
                  </View>
                ))
              : subjects.map((sub) => (
                  <View key={sub} style={styles.subjectRateChip}>
                    <Text style={styles.subjectRateName}>
                      {sub.toUpperCase()}
                    </Text>
                    <Text style={styles.subjectRatePrice}>
                      {formatRate(tutor.hourly_rate_cents)}
                    </Text>
                  </View>
                ))}
          </View>
        </View>

        {/* All Subjects */}
        {subjects.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Specializations</Text>
            <View style={styles.subjectsRow}>
              {subjects.map((sub) => (
                <View key={sub} style={styles.subjectPill}>
                  <Text style={styles.subjectPillText}>{sub}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Availability info */}
        <View style={styles.infoRow}>
          <View style={styles.infoItem}>
            <Ionicons
              name="checkmark-circle"
              size={20}
              color={theme.colors.success}
            />
            <Text style={styles.infoText}>Background Checked</Text>
          </View>
          <View style={styles.infoItem}>
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={theme.colors.primary}
            />
            <Text style={styles.infoText}>Verified Credentials</Text>
          </View>
        </View>

        {/* Bottom spacer for button */}
        <View style={styles.buttonSpacer} />
      </ScrollView>

      {/* Fixed Book button */}
      <View style={styles.bookButtonContainer}>
        <PrimaryButton label="Book Session" onPress={handleBookSession} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  topBarTitle: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  topBarRight: {
    width: 40,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing['2xl'],
  },
  errorText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: theme.spacing['4xl'],
  },
  heroSection: {
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['2xl'],
    paddingHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: theme.spacing.lg,
  },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 40,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  tutorName: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
    textAlign: 'center',
  },
  tutorTitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.lg,
    textAlign: 'center',
  },
  rateBox: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing['2xl'],
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  rateLabel: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  rateValue: {
    ...theme.typography.h2,
    color: theme.colors.primary,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  ratingText: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  reviewCount: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '400',
  },
  section: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing['2xl'],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  sectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  bioText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    lineHeight: 24,
  },
  subjectPricingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  subjectRateChip: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
    minWidth: 72,
  },
  subjectRateName: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  subjectRatePrice: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  subjectsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  subjectPill: {
    backgroundColor: theme.colors.divider,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.xs,
  },
  subjectPillText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing['2xl'],
    marginHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  infoText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  buttonSpacer: {
    height: 80,
  },
  bookButtonContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['2xl'],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
});
