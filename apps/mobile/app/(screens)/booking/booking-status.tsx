import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { PrimaryButton } from '../../../src/components';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Auth expires 7 days from now per business rules
function getAuthExpiry(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function BookingStatusScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    sessionId: string;
    tutorName: string;
    totalCents: string;
    subject: string;
    scheduledStart: string;
    locationName: string;
    cardLast4: string;
    cardBrand: string;
  }>();

  const totalCents = parseInt(params.totalCents ?? '0', 10);

  const handleViewSession = () => {
    router.push({
      pathname: '/(screens)/session-detail',
      params: { sessionId: params.sessionId },
    });
  };

  const handleBackToHome = () => {
    router.replace('/(tabs)/home');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Green/Blue success top section */}
      <View style={styles.successHeader}>
        <View style={styles.successIconOuter}>
          <View style={styles.successIconInner}>
            <Ionicons name="checkmark" size={36} color={theme.colors.surface} />
          </View>
        </View>
        <Text style={styles.successTitle}>Booking Sent!</Text>
        <Text style={styles.successSubtitle}>
          Waiting for {params.tutorName ?? 'the tutor'} to confirm.
        </Text>

        {/* Status badge */}
        <View style={styles.pendingBadge}>
          <Ionicons name="time-outline" size={14} color={theme.colors.warning} />
          <Text style={styles.pendingBadgeText}>Pending Tutor Confirmation</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Payment details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Details</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Status</Text>
            <View style={styles.authorizedBadge}>
              <Text style={styles.authorizedText}>Authorized</Text>
            </View>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Amount</Text>
            <Text style={styles.detailValue}>{formatCents(totalCents)}</Text>
          </View>
          {params.cardLast4 ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Card</Text>
              <Text style={styles.detailValue}>
                {params.cardBrand ? `${params.cardBrand.toUpperCase()} ` : ''}
                ****{params.cardLast4}
              </Text>
            </View>
          ) : null}
          <View style={[styles.detailRow, styles.detailRowLast]}>
            <Text style={styles.detailLabel}>Auth Expires</Text>
            <Text style={styles.detailValue}>{getAuthExpiry()}</Text>
          </View>
        </View>

        {/* Session details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Session Details</Text>

          {/* Tutor card */}
          <View style={styles.tutorRow}>
            <View style={styles.tutorAvatar}>
              <Text style={styles.tutorAvatarText}>
                {(params.tutorName ?? 'T').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.tutorInfo}>
              <Text style={styles.tutorName}>{params.tutorName}</Text>
              <Text style={styles.tutorRole}>Tutor</Text>
            </View>
          </View>

          <View style={styles.sessionDetailRows}>
            <View style={styles.sessionDetailItem}>
              <Ionicons name="book-outline" size={16} color={theme.colors.primary} />
              <View>
                <Text style={styles.sessionDetailLabel}>Subject</Text>
                <Text style={styles.sessionDetailValue}>{params.subject}</Text>
              </View>
            </View>
            <View style={styles.sessionDetailItem}>
              <Ionicons name="calendar-outline" size={16} color={theme.colors.primary} />
              <View>
                <Text style={styles.sessionDetailLabel}>Date & Time</Text>
                <Text style={styles.sessionDetailValue}>
                  {formatDateTime(params.scheduledStart ?? '')}
                </Text>
              </View>
            </View>
            <View style={styles.sessionDetailItem}>
              <Ionicons name="location-outline" size={16} color={theme.colors.primary} />
              <View>
                <Text style={styles.sessionDetailLabel}>Location</Text>
                <Text style={styles.sessionDetailValue}>{params.locationName}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Info note */}
        <View style={styles.infoBox}>
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={theme.colors.primary}
          />
          <Text style={styles.infoText}>
            The tutor has 24 hours to confirm your booking. If they don't respond,
            the booking will be automatically cancelled and your card released.
          </Text>
        </View>

        {/* Actions */}
        <PrimaryButton label="View Session Details" onPress={handleViewSession} />

        <TouchableOpacity onPress={handleBackToHome} style={styles.backLink}>
          <Text style={styles.backLinkText}>Back to Home</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  successHeader: {
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    paddingTop: theme.spacing['3xl'],
    paddingBottom: theme.spacing['3xl'],
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  successIconOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successIconInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    ...theme.typography.h1,
    color: theme.colors.surface,
    textAlign: 'center',
  },
  successSubtitle: {
    ...theme.typography.body,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.xs,
  },
  pendingBadgeText: {
    ...theme.typography.bodySmall,
    color: theme.colors.warning,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
    gap: theme.spacing.lg,
  },
  section: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    ...theme.shadows.card,
  },
  sectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  detailRowLast: {
    borderBottomWidth: 0,
  },
  detailLabel: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  detailValue: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  authorizedBadge: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  authorizedText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  tutorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
    marginBottom: theme.spacing.lg,
  },
  tutorAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tutorAvatarText: {
    ...theme.typography.h3,
    color: theme.colors.primary,
  },
  tutorInfo: {
    flex: 1,
  },
  tutorName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  tutorRole: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  sessionDetailRows: {
    gap: theme.spacing.md,
  },
  sessionDetailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  sessionDetailLabel: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    marginBottom: 2,
  },
  sessionDetailValue: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  infoText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    flex: 1,
    lineHeight: 18,
  },
  backLink: {
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  backLinkText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
});
