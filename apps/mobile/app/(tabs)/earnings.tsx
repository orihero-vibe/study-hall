import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
} from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { api } from '../../src/api/client';
import type { ApiSuccessResponse } from '@studyhall/shared';

// ─── API response types ──────────────────────────────────────────────────────

interface EarningsSummary {
  lessons_completed: number;
  total_earned_cents: number;
  paid_out_cents: number;
  pending_cents: number;
  stripe_account_active: boolean;
  next_payout_date: string | null;
}

interface EarningsSession {
  id: string;
  student_name: string;
  subject: string;
  scheduled_start: string;
  amount_cents: number;
}

interface EarningsWeek {
  label: string;
  period_start: string;
  period_end: string;
  sessions_count: number;
  amount_cents: number;
  status: 'paid' | 'pending' | 'processing';
}

interface EarningsData {
  summary: EarningsSummary;
  recent_sessions: EarningsSession[];
  weekly_history: EarningsWeek[];
  lifetime_earnings_cents: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={statStyles.card}>
      <Text style={statStyles.value}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
    </View>
  );
}

const statStyles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  value: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  label: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
});

function RecentSessionRow({ session }: { session: EarningsSession }) {
  return (
    <View style={rowStyles.container}>
      <View style={rowStyles.left}>
        <Text style={rowStyles.student}>{session.student_name}</Text>
        <View style={rowStyles.subjectChip}>
          <Text style={rowStyles.subjectText}>{session.subject}</Text>
        </View>
        <Text style={rowStyles.date}>{formatDate(session.scheduled_start)}</Text>
      </View>
      <Text style={rowStyles.amount}>{formatCents(session.amount_cents)}</Text>
    </View>
  );
}

const rowStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  left: {
    flex: 1,
    marginRight: theme.spacing.md,
  },
  student: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  subjectChip: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.sectionBg,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.pill,
    marginBottom: 2,
  },
  subjectText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  date: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  amount: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
});

function WeekHistoryRow({ week }: { week: EarningsWeek }) {
  const isPaid = week.status === 'paid';
  return (
    <View style={weekStyles.container}>
      <View style={weekStyles.left}>
        <Text style={weekStyles.label}>{week.label}</Text>
        <Text style={weekStyles.sessions}>{week.sessions_count} session{week.sessions_count !== 1 ? 's' : ''}</Text>
      </View>
      <View style={weekStyles.right}>
        <Text style={weekStyles.amount}>{formatCents(week.amount_cents)}</Text>
        {isPaid ? (
          <View style={weekStyles.paidBadge}>
            <Ionicons name="checkmark" size={10} color={theme.colors.success} />
            <Text style={weekStyles.paidText}>PAID</Text>
          </View>
        ) : (
          <View style={weekStyles.pendingBadge}>
            <Text style={weekStyles.pendingText}>{week.status.toUpperCase()}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const weekStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  left: {
    flex: 1,
  },
  label: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  sessions: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  right: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.pill,
  },
  paidText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.success,
  },
  pendingBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.pill,
  },
  pendingText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.warning,
  },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function EarningsScreen() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['earnings'],
    queryFn: () => api.get<ApiSuccessResponse<EarningsData>>('/tutors/earnings'),
  });

  const earnings = data?.data;
  const summary = earnings?.summary;

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.loadingText}>Loading earnings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !summary) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Ionicons name="alert-circle-outline" size={40} color={theme.colors.error} />
          <Text style={styles.errorTitle}>Unable to load earnings</Text>
          <Text style={styles.errorSubtitle}>Please check your connection and try again.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const noBankAccount = !summary.stripe_account_active;
  const recentSessions = earnings?.recent_sessions ?? [];
  const weeklyHistory = earnings?.weekly_history ?? [];
  const lifetimeEarnings = earnings?.lifetime_earnings_cents ?? 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Text style={styles.screenTitle}>Earnings</Text>

        {/* Bank account banner */}
        {noBankAccount ? (
          <View style={styles.warningBanner}>
            <Ionicons name="warning-outline" size={18} color={theme.colors.warning} />
            <View style={styles.bannerContent}>
              <Text style={styles.warningBannerText}>
                Connect your bank account to receive payouts
              </Text>
              <TouchableOpacity onPress={() => router.push('/(screens)/connect-bank')}>
                <Text style={styles.bannerLink}>Connect Bank Account →</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
            <View style={styles.bannerContent}>
              <Text style={styles.successBannerText}>Bank account connected</Text>
              {summary.next_payout_date && (
                <Text style={styles.nextPayoutText}>
                  Next payout: {formatDate(summary.next_payout_date)}
                </Text>
              )}
            </View>
          </View>
        )}

        {/* Lifetime earnings (when history available) */}
        {lifetimeEarnings > 0 && (
          <View style={styles.lifetimeCard}>
            <Text style={styles.lifetimeLabel}>Total Lifetime Earnings</Text>
            <Text style={styles.lifetimeValue}>{formatCents(lifetimeEarnings)}</Text>
          </View>
        )}

        {/* Stats grid */}
        <View style={styles.statsGrid}>
          <View style={styles.statsRow}>
            <StatCard
              label="Lessons Completed"
              value={String(summary.lessons_completed)}
            />
            <StatCard
              label="Total Earned"
              value={formatCents(summary.total_earned_cents)}
            />
          </View>
          <View style={styles.statsRow}>
            <StatCard
              label="Paid Out"
              value={formatCents(summary.paid_out_cents)}
            />
            <StatCard
              label="Pending"
              value={formatCents(summary.pending_cents)}
            />
          </View>
        </View>

        {/* Payout schedule info */}
        <View style={styles.scheduleCard}>
          <Text style={styles.scheduleTitle}>Payout Schedule</Text>
          <View style={styles.scheduleRow}>
            <Ionicons name="calendar-outline" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.scheduleText}>Weekly payouts - Every Monday</Text>
          </View>
          <View style={styles.scheduleRow}>
            <Ionicons name="cash-outline" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.scheduleText}>Minimum threshold - $25.00</Text>
          </View>
          <Text style={styles.rolloverNote}>Earnings below $25 roll over to next week</Text>
        </View>

        {/* Recent sessions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Sessions</Text>
          {recentSessions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="calendar-outline" size={32} color={theme.colors.textTertiary} />
              <Text style={styles.emptyText}>No sessions yet</Text>
              <Text style={styles.emptySubtext}>
                Completed sessions will appear here
              </Text>
            </View>
          ) : (
            <View style={styles.listCard}>
              {recentSessions.map((session) => (
                <RecentSessionRow key={session.id} session={session} />
              ))}
              <TouchableOpacity
                style={styles.viewAllBtn}
                onPress={() => router.push('/(tabs)/sessions')}
              >
                <Text style={styles.viewAllText}>View All Sessions →</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Weekly history */}
        {weeklyHistory.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Earnings History</Text>
            <View style={styles.listCard}>
              {weeklyHistory.map((week) => (
                <WeekHistoryRow key={week.period_start} week={week} />
              ))}
            </View>
          </View>
        )}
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
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  loadingText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
  },
  errorTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  errorSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  screenTitle: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing['2xl'],
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#DCFCE7',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
  },
  bannerContent: {
    flex: 1,
    gap: 4,
  },
  warningBannerText: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: '#92400E',
  },
  successBannerText: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: '#166534',
  },
  bannerLink: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  nextPayoutText: {
    ...theme.typography.caption,
    color: '#166534',
  },
  lifetimeCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  lifetimeLabel: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  lifetimeValue: {
    fontSize: 32,
    fontWeight: '700',
    color: theme.colors.success,
  },
  statsGrid: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
  },
  statsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  scheduleCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  scheduleTitle: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  scheduleText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  rolloverNote: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    marginTop: theme.spacing.xs,
    fontStyle: 'italic',
  },
  section: {
    marginBottom: theme.spacing['2xl'],
  },
  sectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  listCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.lg,
    ...theme.shadows.card,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['3xl'],
    alignItems: 'center',
    gap: theme.spacing.sm,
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
  viewAllBtn: {
    paddingVertical: theme.spacing.lg,
    alignItems: 'center',
  },
  viewAllText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
});
