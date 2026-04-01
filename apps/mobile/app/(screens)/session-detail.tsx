import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { BackButton, StatusBadge, PrimaryButton } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';
import { useAuth } from '../../src/contexts/AuthContext';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDateLong(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeRange(start: string, end: string): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  return `${fmt(start)} - ${fmt(end)}`;
}

export default function SessionDetailScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => sessionEndpoints.getById(sessionId),
    enabled: !!sessionId,
  });

  const session = data?.data;

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.errorText}>Could not load session details.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const canCancel =
    session.status === 'confirmed' || session.status === 'pending_tutor_confirmation';
  const canViewQr =
    session.status === 'confirmed' || session.status === 'in_progress';
  const canScan = user?.role === 'tutor' && (session.status === 'confirmed' || session.status === 'in_progress');

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Session Detail</Text>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Status badge */}
        <View style={styles.statusRow}>
          <StatusBadge status={session.status} />
        </View>

        {/* Tutor / Student card */}
        <View style={styles.section}>
          <View style={styles.personRow}>
            <View style={styles.personAvatar}>
              <Text style={styles.personAvatarText}>
                {(user?.role === 'tutor'
                  ? session.student_name
                  : session.tutor_name ?? 'T'
                ).charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.personInfo}>
              <Text style={styles.personName}>
                {user?.role === 'tutor' ? session.student_name : session.tutor_name}
              </Text>
              <Text style={styles.personRole}>
                {user?.role === 'tutor' ? 'Student' : 'Tutor'}
              </Text>
            </View>
          </View>
        </View>

        {/* Session details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Session Details</Text>

          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="calendar-outline" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Date</Text>
              <Text style={styles.detailValue}>{formatDateLong(session.scheduled_start)}</Text>
            </View>
          </View>

          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="time-outline" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Time</Text>
              <Text style={styles.detailValue}>
                {formatTimeRange(session.scheduled_start, session.scheduled_end)}
              </Text>
            </View>
          </View>

          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="person-outline" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Student</Text>
              <Text style={styles.detailValue}>{session.student_name}</Text>
            </View>
          </View>

          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="book-outline" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Subject</Text>
              <Text style={styles.detailValue}>{session.subject}</Text>
            </View>
          </View>

          <View style={[styles.detailItem, styles.detailItemLast]}>
            <View style={styles.detailIcon}>
              <Ionicons name="location-outline" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Location</Text>
              <Text style={styles.detailValue}>{session.location_name}</Text>
              <Text style={styles.detailSubValue}>{session.location_address}</Text>
            </View>
          </View>
        </View>

        {/* Cost breakdown */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Cost Breakdown</Text>
          <View style={styles.costRow}>
            <Text style={styles.costLabel}>Tutor Rate</Text>
            <Text style={styles.costValue}>{formatCents(session.tutor_rate_cents)}</Text>
          </View>
          <View style={styles.costRow}>
            <Text style={styles.costLabel}>Platform Fee</Text>
            <Text style={styles.costValue}>{formatCents(session.platform_fee_cents)}</Text>
          </View>
          <View style={styles.costDivider} />
          <View style={styles.costRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatCents(session.total_cents)}</Text>
          </View>

          {/* Payment method */}
          <View style={styles.paymentMethodRow}>
            <Ionicons name="card-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.paymentMethodText}>Visa •••• 4242</Text>
            <View style={styles.authorizedBadge}>
              <Ionicons name="checkmark-circle" size={12} color={theme.colors.success} />
              <Text style={styles.authorizedText}>Authorized</Text>
            </View>
          </View>
        </View>

        {/* Actions */}
        <View style={styles.actionsSection}>
          {user?.role === 'parent' && canViewQr && (
            <PrimaryButton
              label="View QR Code"
              onPress={() =>
                router.push({
                  pathname: '/(screens)/session-qr',
                  params: { sessionId: session.id },
                })
              }
            />
          )}

          {canScan && (
            <PrimaryButton
              label="Scan QR Code"
              onPress={() =>
                router.push({
                  pathname: '/(screens)/qr-scanner',
                  params: { sessionId: session.id },
                })
              }
            />
          )}

          <TouchableOpacity
            style={styles.messageButton}
            onPress={() =>
              router.push({
                pathname: '/(screens)/messages',
                params: { sessionId: session.id },
              })
            }
            activeOpacity={0.8}
          >
            <Ionicons name="chatbubble-outline" size={18} color={theme.colors.primary} />
            <Text style={styles.messageButtonText}>
              Message {user?.role === 'tutor' ? 'Student' : 'Tutor'}
            </Text>
          </TouchableOpacity>

          {canCancel && (
            <TouchableOpacity
              style={styles.cancelLink}
              onPress={() =>
                router.push({
                  pathname: '/(screens)/cancel-session',
                  params: { sessionId: session.id },
                })
              }
            >
              <Text style={styles.cancelLinkText}>Cancel Session</Text>
            </TouchableOpacity>
          )}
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
  centered: {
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
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['4xl'],
    gap: theme.spacing.lg,
  },
  statusRow: {
    alignItems: 'flex-start',
  },
  // Person card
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
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  personAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatarText: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  personInfo: {
    flex: 1,
  },
  personName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  personRole: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  // Detail items
  detailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
    marginBottom: theme.spacing.lg,
  },
  detailItemLast: {
    paddingBottom: 0,
    borderBottomWidth: 0,
    marginBottom: 0,
  },
  detailIcon: {
    width: 24,
    alignItems: 'center',
    paddingTop: 2,
  },
  detailContent: {
    flex: 1,
  },
  detailLabel: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    marginBottom: 2,
  },
  detailValue: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  detailSubValue: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  // Cost breakdown
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  costLabel: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  costValue: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  costDivider: {
    height: 1,
    backgroundColor: theme.colors.divider,
    marginVertical: theme.spacing.sm,
  },
  totalLabel: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '700',
  },
  totalValue: {
    ...theme.typography.h3,
    color: theme.colors.primary,
  },
  paymentMethodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.divider,
  },
  paymentMethodText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  authorizedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.pill,
  },
  authorizedText: {
    ...theme.typography.caption,
    color: theme.colors.success,
    fontWeight: '600',
  },
  // Actions
  actionsSection: {
    gap: theme.spacing.md,
  },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.lg,
  },
  messageButtonText: {
    ...theme.typography.button,
    color: theme.colors.primary,
  },
  cancelLink: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  cancelLinkText: {
    ...theme.typography.body,
    color: theme.colors.error,
    fontWeight: '600',
  },
});
