import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { BackButton, PrimaryButton } from '../../../src/components';
import { sessionEndpoints, type PaymentMethod } from '../../../src/api/endpoints/sessions';
import { parentEndpoints } from '../../../src/api/endpoints/parents';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SummaryRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View style={rowStyles.row}>
      <Text style={[rowStyles.label, bold && rowStyles.bold]}>{label}</Text>
      <Text style={[rowStyles.value, bold && rowStyles.bold]}>{value}</Text>
    </View>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  label: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  value: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
    flex: 1,
    textAlign: 'right',
  },
  bold: {
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontSize: 17,
  },
});

export default function BookingSummaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tutorId: string;
    tutorName: string;
    studentId: string;
    subject: string;
    rateCents: string;
    scheduledStart: string;
    scheduledEnd: string;
    locationId: string;
    locationName: string;
    locationAddress: string;
  }>();

  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<string>('');

  const rateCents = parseInt(params.rateCents ?? '0', 10);
  // Platform fee = 15% on top of tutor rate
  const platformFeeCents = Math.round(rateCents * 0.15);
  const totalCents = rateCents + platformFeeCents;

  const { data: studentsData } = useQuery({
    queryKey: ['students'],
    queryFn: () => parentEndpoints.getStudents(),
  });

  const { data: paymentMethodsData, isLoading: pmLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => sessionEndpoints.getPaymentMethods(),
  });

  const students = studentsData?.data ?? [];
  const paymentMethods: PaymentMethod[] = paymentMethodsData?.data ?? [];
  const student = students.find((s) => s.id === params.studentId);
  const defaultPm = paymentMethods[0];

  const activePaymentMethodId =
    selectedPaymentMethodId ||
    (defaultPm ? defaultPm.id : '');

  const activePm = paymentMethods.find((pm) => pm.id === activePaymentMethodId) ?? defaultPm;

  const createSessionMutation = useMutation({
    mutationFn: () =>
      sessionEndpoints.create({
        tutor_id: params.tutorId,
        student_id: params.studentId,
        location_id: params.locationId,
        subject: params.subject,
        scheduled_start: params.scheduledStart,
        scheduled_end: params.scheduledEnd,
        payment_method_id: activePaymentMethodId,
      }),
    onSuccess: (res) => {
      router.replace({
        pathname: '/(screens)/booking/booking-status',
        params: {
          sessionId: res.data.id,
          tutorName: params.tutorName,
          totalCents: String(totalCents),
          subject: params.subject,
          scheduledStart: params.scheduledStart,
          locationName: params.locationName,
          cardLast4: activePm?.last4 ?? '',
          cardBrand: activePm?.brand ?? '',
        },
      });
    },
    onError: (err) => {
      Alert.alert(
        'Booking Failed',
        err instanceof Error ? err.message : 'Failed to create booking. Please try again.'
      );
    },
  });

  const handleConfirmPay = () => {
    if (!activePaymentMethodId) {
      Alert.alert('Payment Required', 'Please add a payment method to continue.');
      return;
    }
    createSessionMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Confirm Booking</Text>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Booking summary */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Booking Summary</Text>
          <SummaryRow label="Tutor" value={params.tutorName ?? ''} />
          <SummaryRow label="Student" value={student?.full_name ?? params.studentId} />
          <SummaryRow label="Subject" value={params.subject ?? ''} />
          <SummaryRow
            label="Date & Time"
            value={formatDateTime(params.scheduledStart ?? '')}
          />
          <View style={[rowStyles.row, { borderBottomWidth: 0 }]}>
            <Text style={rowStyles.label}>Location</Text>
            <View style={styles.locationValueCol}>
              <Text style={styles.locationValueName}>{params.locationName}</Text>
              <Text style={styles.locationValueAddr}>{params.locationAddress}</Text>
            </View>
          </View>
        </View>

        {/* Cost breakdown */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Cost Breakdown</Text>
          <SummaryRow
            label="Tutor Rate"
            value={formatCents(rateCents)}
          />
          <SummaryRow
            label="Platform Fee (15%)"
            value={formatCents(platformFeeCents)}
          />
          <View style={[rowStyles.row, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatCents(totalCents)}</Text>
          </View>
        </View>

        {/* Payment method */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>
          {pmLoading ? (
            <View style={styles.pmLoading}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
            </View>
          ) : activePm ? (
            <View style={styles.pmRow}>
              <View style={styles.pmIcon}>
                <Ionicons name="card-outline" size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.pmInfo}>
                <Text style={styles.pmBrand}>{activePm.brand.toUpperCase()}</Text>
                <Text style={styles.pmLast4}>
                  ending in {activePm.last4}
                </Text>
              </View>
              <TouchableOpacity>
                <Text style={styles.changeText}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.noPaymentRow}>
              <Ionicons
                name="add-circle-outline"
                size={20}
                color={theme.colors.primary}
              />
              <Text style={styles.addPaymentText}>Add payment method</Text>
            </View>
          )}
        </View>

        {/* Auth note */}
        <Text style={styles.authNote}>
          Your card will be authorized but not charged until the session is completed.
          Authorization expires in 7 days.
        </Text>
      </ScrollView>

      <View style={styles.bottomBar}>
        <PrimaryButton
          label={`Confirm Pay ${formatCents(totalCents)}`}
          onPress={handleConfirmPay}
          loading={createSessionMutation.isPending}
          disabled={createSessionMutation.isPending || !activePaymentMethodId}
        />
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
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
    marginBottom: theme.spacing.sm,
  },
  locationValueCol: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 2,
  },
  locationValueName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
    textAlign: 'right',
  },
  locationValueAddr: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'right',
  },
  totalRow: {
    borderBottomWidth: 0,
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  totalLabel: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  totalValue: {
    ...theme.typography.h2,
    color: theme.colors.primary,
  },
  pmLoading: {
    paddingVertical: theme.spacing.lg,
    alignItems: 'center',
  },
  pmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingTop: theme.spacing.sm,
  },
  pmIcon: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pmInfo: {
    flex: 1,
  },
  pmBrand: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    fontWeight: '700',
  },
  pmLast4: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  changeText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  noPaymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
  },
  addPaymentText: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  authNote: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
  },
  bottomBar: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['2xl'],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
});
