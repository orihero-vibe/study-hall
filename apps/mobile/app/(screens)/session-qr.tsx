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
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import { theme } from '../../src/theme';
import { BackButton } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';
import { qrEndpoints, type QrCodeWithStatus } from '../../src/api/endpoints/qr';

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return '0s';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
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

interface QrStateIndicatorProps {
  state: QrCodeWithStatus['state'];
  secondsUntilActive: number | null;
  secondsUntilExpiry: number | null;
}

function QrStateIndicator({ state, secondsUntilActive, secondsUntilExpiry }: QrStateIndicatorProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  if (state === 'not_yet_active') {
    const remaining = (secondsUntilActive ?? 0) - tick;
    return (
      <View style={styles.stateBox}>
        <Ionicons name="time-outline" size={18} color={theme.colors.warning} />
        <Text style={styles.stateTextWarning}>
          QR code activates in {formatCountdown(Math.max(0, remaining))}
        </Text>
      </View>
    );
  }

  if (state === 'active') {
    const remaining = (secondsUntilExpiry ?? 0) - tick;
    return (
      <View style={[styles.stateBox, styles.stateBoxActive]}>
        <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
        <Text style={styles.stateTextSuccess}>
          Active — expires in {formatCountdown(Math.max(0, remaining))}
        </Text>
      </View>
    );
  }

  if (state === 'checked_in') {
    return (
      <View style={[styles.stateBox, styles.stateBoxCheckedIn]}>
        <Ionicons name="checkmark-circle" size={18} color={theme.colors.primary} />
        <Text style={styles.stateTextPrimary}>Session in Progress</Text>
      </View>
    );
  }

  if (state === 'expired' || state === 'completed') {
    return (
      <View style={[styles.stateBox, styles.stateBoxExpired]}>
        <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
        <Text style={styles.stateTextSecondary}>This session has already ended</Text>
      </View>
    );
  }

  return null;
}

export default function SessionQrScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();

  const { data: sessionData, isLoading: sessionLoading } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => sessionEndpoints.getById(sessionId),
    enabled: !!sessionId,
  });

  const { data: qrData, isLoading: qrLoading, refetch: refetchQr } = useQuery({
    queryKey: ['session-qr', sessionId],
    queryFn: () => qrEndpoints.getForSession(sessionId),
    enabled: !!sessionId,
    refetchInterval: (query) => {
      const state = query.state.data?.data?.state;
      // Refetch every 30s when active, every 60s otherwise
      if (state === 'active' || state === 'not_yet_active') return 30_000;
      return false;
    },
  });

  const session = sessionData?.data;
  const qr = qrData?.data;

  const isLoading = sessionLoading || qrLoading;

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
          <Text style={styles.topBarTitle}>Session QR</Text>
          <View style={styles.topBarRight} />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!session || !qr) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <BackButton />
          <Text style={styles.topBarTitle}>Session QR</Text>
          <View style={styles.topBarRight} />
        </View>
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.errorText}>QR code not available.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isExpired = qr.state === 'expired' || qr.state === 'completed';
  const qrPayload = JSON.stringify({ token: qr.token, hmac: qr.hmac });

  const qrBorderColor =
    qr.state === 'active' ? theme.colors.success
      : qr.state === 'checked_in' ? theme.colors.primary
      : qr.state === 'not_yet_active' ? theme.colors.warning
      : theme.colors.border;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Session QR</Text>
        <TouchableOpacity
          onPress={() => refetchQr()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="refresh-outline" size={22} color={theme.colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Session summary */}
        <View style={styles.sessionInfoCard}>
          <Text style={styles.sessionInfoName}>{session.tutor_name}</Text>
          <Text style={styles.sessionInfoSubject}>{session.subject}</Text>
          <View style={styles.sessionInfoRow}>
            <Ionicons name="calendar-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.sessionInfoDetail}>
              {formatDateTime(session.scheduled_start)}
            </Text>
          </View>
          <View style={styles.sessionInfoRow}>
            <Ionicons name="location-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.sessionInfoDetail} numberOfLines={1}>
              {session.location_name}
            </Text>
          </View>
        </View>

        {/* QR code container */}
        <View style={[styles.qrContainer, { borderColor: qrBorderColor }]}>
          {isExpired ? (
            <View style={styles.qrExpiredOverlay}>
              <Ionicons name="close-circle" size={48} color={theme.colors.textTertiary} />
              <Text style={styles.qrExpiredText}>Session Ended</Text>
            </View>
          ) : (
            <QRCode
              value={qrPayload}
              size={220}
              color={theme.colors.textPrimary}
              backgroundColor={theme.colors.surface}
            />
          )}
        </View>

        {/* QR ID */}
        <Text style={styles.qrId}>QR ID: {qr.id.slice(0, 8).toUpperCase()}</Text>

        {/* State indicator */}
        <QrStateIndicator
          state={qr.state}
          secondsUntilActive={qr.seconds_until_active}
          secondsUntilExpiry={qr.seconds_until_expiry}
        />

        {/* Instructions */}
        {!isExpired && (
          <>
            <Text style={styles.instructionPrimary}>
              Show this QR code to your tutor
            </Text>
            <Text style={styles.instructionSecondary}>
              Your tutor will scan this to check you in/out
            </Text>

            <View style={styles.infoBox}>
              <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
              <Text style={styles.infoBoxText}>
                QR code activates 15 minutes before your session and expires 30 minutes after the scheduled end.
              </Text>
            </View>
          </>
        )}

        {/* Bottom actions */}
        <View style={styles.bottomActions}>
          <TouchableOpacity
            style={styles.actionLink}
            onPress={() =>
              router.push({
                pathname: '/(screens)/messages',
                params: { sessionId: session.id },
              })
            }
          >
            <Ionicons name="chatbubble-outline" size={18} color={theme.colors.primary} />
            <Text style={styles.actionLinkText}>Messages</Text>
          </TouchableOpacity>

          <View style={styles.actionDivider} />

          <TouchableOpacity
            style={styles.actionLink}
            onPress={() => router.back()}
          >
            <Ionicons name="document-text-outline" size={18} color={theme.colors.primary} />
            <Text style={styles.actionLinkText}>Details</Text>
          </TouchableOpacity>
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
    alignItems: 'center',
    gap: theme.spacing.xl,
  },
  // Session info
  sessionInfoCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    alignItems: 'center',
    gap: theme.spacing.sm,
    ...theme.shadows.card,
  },
  sessionInfoName: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  sessionInfoSubject: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  sessionInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  sessionInfoDetail: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  // QR code
  qrContainer: {
    width: 264,
    height: 264,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 3,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.elevated,
  },
  qrExpiredOverlay: {
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  qrExpiredText: {
    ...theme.typography.body,
    color: theme.colors.textTertiary,
    fontWeight: '600',
  },
  qrId: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    letterSpacing: 1,
    fontFamily: 'monospace',
  },
  // State indicator
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: '#FEF3C7',
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  stateBoxActive: {
    backgroundColor: '#F0FDF4',
  },
  stateBoxCheckedIn: {
    backgroundColor: theme.colors.sectionBg,
  },
  stateBoxExpired: {
    backgroundColor: theme.colors.divider,
  },
  stateTextWarning: {
    ...theme.typography.bodySmall,
    color: theme.colors.warning,
    fontWeight: '600',
  },
  stateTextSuccess: {
    ...theme.typography.bodySmall,
    color: theme.colors.success,
    fontWeight: '600',
  },
  stateTextPrimary: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  stateTextSecondary: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  // Instructions
  instructionPrimary: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    textAlign: 'center',
  },
  instructionSecondary: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
  },
  infoBoxText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    flex: 1,
    lineHeight: 18,
  },
  // Bottom actions
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xl,
    marginTop: theme.spacing.md,
  },
  actionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  actionLinkText: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  actionDivider: {
    width: 1,
    height: 20,
    backgroundColor: theme.colors.border,
  },
});
