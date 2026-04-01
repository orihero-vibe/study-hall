import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { theme } from '../../src/theme';
import { BackButton, PrimaryButton, SecondaryButton } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function isMoreThan24HoursBefore(scheduledStart: string): boolean {
  const start = new Date(scheduledStart).getTime();
  const now = Date.now();
  return start - now > 24 * 60 * 60 * 1000;
}

export default function CancelSessionScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [cancelled, setCancelled] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => sessionEndpoints.getById(sessionId),
    enabled: !!sessionId,
  });

  const cancelMutation = useMutation({
    mutationFn: () => sessionEndpoints.cancel(sessionId, 'Cancelled by parent'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
      setCancelled(true);
    },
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

  if (!session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
        </View>
        <View style={styles.centered}>
          <Text style={styles.errorText}>Session not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Post-cancellation success screen
  if (cancelled) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.cancelledContent}>
          <View style={styles.cancelledIconContainer}>
            <Ionicons name="close-circle" size={72} color={theme.colors.error} />
          </View>
          <Text style={styles.cancelledTitle}>Session Cancelled</Text>
          <Text style={styles.cancelledSubtitle}>
            Your session has been cancelled successfully.
          </Text>

          <View style={styles.cancelledDetails}>
            <View style={styles.cancelledRow}>
              <Text style={styles.cancelledLabel}>Subject</Text>
              <Text style={styles.cancelledValue}>{session.subject}</Text>
            </View>
            <View style={styles.cancelledRow}>
              <Text style={styles.cancelledLabel}>Tutor</Text>
              <Text style={styles.cancelledValue}>{session.tutor_name}</Text>
            </View>
            <View style={styles.cancelledRow}>
              <Text style={styles.cancelledLabel}>Amount</Text>
              <Text style={styles.cancelledValue}>{formatCents(session.total_cents)}</Text>
            </View>
          </View>

          <View style={styles.cancelledActions}>
            <PrimaryButton
              label="Back to Sessions"
              onPress={() => router.replace('/(tabs)/sessions')}
            />
            <TouchableOpacity
              style={styles.findTutorLink}
              onPress={() => router.replace('/(tabs)/find-tutor')}
            >
              <Text style={styles.findTutorLinkText}>Find Another Tutor</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const fullRefund = isMoreThan24HoursBefore(session.scheduled_start);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Cancel Session</Text>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Confirmation prompt */}
        <View style={styles.confirmCard}>
          <View style={styles.warningIconContainer}>
            <Ionicons name="alert-circle" size={40} color={theme.colors.error} />
          </View>
          <Text style={styles.confirmTitle}>Cancel Session?</Text>
          <Text style={styles.confirmSubtitle}>
            Are you sure you want to cancel this session?
          </Text>
        </View>

        {/* Refund / Charge info */}
        {fullRefund ? (
          <View style={styles.refundBox}>
            <View style={styles.refundBoxHeader}>
              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
              <Text style={styles.refundBoxTitle}>Full Refund</Text>
            </View>
            <Text style={styles.refundBoxBody}>
              Since you are cancelling more than 24 hours before the session, you will receive a full refund.
            </Text>
            <View style={styles.refundAmountRow}>
              <Text style={styles.refundAmountLabel}>Refund amount:</Text>
              <Text style={styles.refundAmountValue}>{formatCents(session.total_cents)}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.chargeBox}>
            <View style={styles.chargeBoxHeader}>
              <Ionicons name="warning" size={20} color={theme.colors.error} />
              <Text style={styles.chargeBoxTitle}>No Refund</Text>
            </View>
            <Text style={styles.chargeBoxBody}>
              Since you are cancelling within 24 hours of the session, you will be charged the full amount.
            </Text>
            <View style={styles.chargeAmountRow}>
              <Text style={styles.chargeAmountLabel}>Amount to be charged:</Text>
              <Text style={styles.chargeAmountValue}>{formatCents(session.total_cents)}</Text>
            </View>
          </View>
        )}

        {/* Disclaimer */}
        <Text style={styles.disclaimer}>
          Additional costs may apply for late cancellations. Review our cancellation policy for details.
        </Text>

        {/* Error message */}
        {cancelMutation.isError && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={16} color={theme.colors.error} />
            <Text style={styles.errorBannerText}>
              {cancelMutation.error instanceof Error
                ? cancelMutation.error.message
                : 'Failed to cancel session. Please try again.'}
            </Text>
          </View>
        )}

        {/* Action buttons */}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.cancelConfirmButton}
            onPress={() => cancelMutation.mutate()}
            disabled={cancelMutation.isPending}
            activeOpacity={0.8}
          >
            {cancelMutation.isPending ? (
              <ActivityIndicator size="small" color={theme.colors.surface} />
            ) : (
              <Text style={styles.cancelConfirmText}>YES, CANCEL SESSION</Text>
            )}
          </TouchableOpacity>

          <SecondaryButton
            label="Keep Session"
            onPress={() => router.back()}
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
  },
  errorText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing['4xl'],
    gap: theme.spacing.xl,
  },
  // Confirm card
  confirmCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    gap: theme.spacing.md,
    ...theme.shadows.card,
  },
  warningIconContainer: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.sm,
  },
  confirmTitle: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  confirmSubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  // Refund box
  refundBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  refundBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  refundBoxTitle: {
    ...theme.typography.body,
    color: theme.colors.success,
    fontWeight: '700',
  },
  refundBoxBody: {
    ...theme.typography.bodySmall,
    color: '#166534',
    lineHeight: 20,
  },
  refundAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#BBF7D0',
  },
  refundAmountLabel: {
    ...theme.typography.bodySmall,
    color: '#166534',
    fontWeight: '600',
  },
  refundAmountValue: {
    ...theme.typography.body,
    color: theme.colors.success,
    fontWeight: '700',
  },
  // Charge box
  chargeBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  chargeBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  chargeBoxTitle: {
    ...theme.typography.body,
    color: theme.colors.error,
    fontWeight: '700',
  },
  chargeBoxBody: {
    ...theme.typography.bodySmall,
    color: '#991B1B',
    lineHeight: 20,
  },
  chargeAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#FECACA',
  },
  chargeAmountLabel: {
    ...theme.typography.bodySmall,
    color: '#991B1B',
    fontWeight: '600',
  },
  chargeAmountValue: {
    ...theme.typography.body,
    color: theme.colors.error,
    fontWeight: '700',
  },
  disclaimer: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: '#FEE2E2',
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
  },
  errorBannerText: {
    ...theme.typography.bodySmall,
    color: theme.colors.error,
    flex: 1,
  },
  actions: {
    gap: theme.spacing.md,
  },
  cancelConfirmButton: {
    backgroundColor: theme.colors.error,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  cancelConfirmText: {
    ...theme.typography.button,
    color: theme.colors.surface,
    letterSpacing: 0.5,
  },
  // Post-cancellation screen
  cancelledContent: {
    flex: 1,
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['4xl'],
    paddingBottom: theme.spacing['4xl'],
    alignItems: 'center',
    gap: theme.spacing.xl,
  },
  cancelledIconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelledTitle: {
    ...theme.typography.h1,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  cancelledSubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  cancelledDetails: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
    ...theme.shadows.card,
  },
  cancelledRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cancelledLabel: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  cancelledValue: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  cancelledActions: {
    width: '100%',
    gap: theme.spacing.md,
  },
  findTutorLink: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  findTutorLinkText: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '600',
  },
});
