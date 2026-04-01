import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState, useCallback } from 'react';
import { theme } from '../../src/theme';
import { StatusBadge } from '../../src/components';
import { sessionEndpoints, type SessionWithDetails } from '../../src/api/endpoints/sessions';
import { useAuth } from '../../src/contexts/AuthContext';

type FilterTab = 'upcoming' | 'pending' | 'past';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatTime(start: string, end: string): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  return `${fmt(start)} - ${fmt(end)}`;
}

interface SessionCardProps {
  session: SessionWithDetails;
  tab: FilterTab;
  userRole: string;
  onPress: () => void;
  onCancel?: () => void;
}

function SessionCard({ session, tab, userRole, onPress, onCancel }: SessionCardProps) {
  const avatarLetter = (userRole === 'tutor'
    ? session.student_name
    : session.tutor_name ?? 'T'
  ).charAt(0).toUpperCase();

  const displayName = userRole === 'tutor' ? session.student_name : session.tutor_name;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.cardHeader}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{avatarLetter}</Text>
        </View>
        <View style={styles.cardHeaderInfo}>
          <Text style={styles.cardName}>{displayName}</Text>
          <Text style={styles.cardSubject}>{session.subject}</Text>
        </View>
        <StatusBadge status={session.status} />
      </View>

      <View style={styles.cardDivider} />

      <View style={styles.cardDetails}>
        <View style={styles.cardDetailRow}>
          <Ionicons name="calendar-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={styles.cardDetailText}>{formatDate(session.scheduled_start)}</Text>
        </View>
        <View style={styles.cardDetailRow}>
          <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={styles.cardDetailText}>
            {formatTime(session.scheduled_start, session.scheduled_end)}
          </Text>
        </View>
        <View style={styles.cardDetailRow}>
          <Ionicons name="location-outline" size={14} color={theme.colors.textSecondary} />
          <Text style={styles.cardDetailText} numberOfLines={1}>
            {session.location_name}
          </Text>
        </View>
        <View style={styles.cardPriceRow}>
          <Text style={styles.cardPrice}>{formatCents(session.total_cents)}</Text>
        </View>
      </View>

      {tab === 'pending' && (
        <View style={styles.pendingBanner}>
          <Ionicons name="time-outline" size={14} color={theme.colors.warning} />
          <Text style={styles.pendingBannerText}>
            Waiting for tutor confirmation
          </Text>
        </View>
      )}

      {tab === 'pending' && (
        <View style={styles.pendingNote}>
          <Text style={styles.pendingNoteText}>
            Tutor processing {formatCents(session.total_cents)} and needs to confirm
          </Text>
        </View>
      )}

      {tab === 'upcoming' && (
        <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      )}

      {tab === 'past' && (
        <TouchableOpacity style={styles.receiptButton} onPress={onPress}>
          <Text style={styles.receiptButtonText}>View Receipt</Text>
          <Ionicons name="chevron-forward" size={14} color={theme.colors.primary} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
}

function EmptyState({ tab }: { tab: FilterTab }) {
  const messages: Record<FilterTab, { icon: string; title: string; subtitle: string }> = {
    upcoming: {
      icon: 'calendar-outline',
      title: 'No upcoming sessions',
      subtitle: 'Book a session with a tutor to get started.',
    },
    pending: {
      icon: 'time-outline',
      title: 'No pending sessions',
      subtitle: 'Sessions awaiting tutor confirmation will appear here.',
    },
    past: {
      icon: 'checkmark-circle-outline',
      title: 'No past sessions',
      subtitle: 'Completed and cancelled sessions will appear here.',
    },
  };

  const msg = messages[tab];

  return (
    <View style={styles.emptyContainer}>
      <Ionicons
        name={msg.icon as keyof typeof Ionicons.glyphMap}
        size={56}
        color={theme.colors.border}
      />
      <Text style={styles.emptyTitle}>{msg.title}</Text>
      <Text style={styles.emptySubtitle}>{msg.subtitle}</Text>
    </View>
  );
}

export default function SessionsScreen() {
  const [activeTab, setActiveTab] = useState<FilterTab>('upcoming');
  const router = useRouter();
  const { user } = useAuth();

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['sessions', activeTab],
    queryFn: () => sessionEndpoints.list(activeTab),
  });

  const sessions = data?.data ?? [];

  const handleTabChange = useCallback((tab: FilterTab) => {
    setActiveTab(tab);
  }, []);

  const FILTER_TABS: { key: FilterTab; label: string }[] = [
    { key: 'upcoming', label: 'Upcoming' },
    { key: 'pending', label: 'Pending' },
    { key: 'past', label: 'Past' },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My sessions</Text>
      </View>

      {/* Filter tabs */}
      <View style={styles.filterTabsContainer}>
        {FILTER_TABS.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[
              styles.filterTab,
              activeTab === tab.key && styles.filterTabActive,
            ]}
            onPress={() => handleTabChange(tab.key)}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.filterTabText,
                activeTab === tab.key && styles.filterTabTextActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Session list */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            sessions.length === 0 && styles.listContentEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={<EmptyState tab={activeTab} />}
          renderItem={({ item }) => (
            <SessionCard
              session={item}
              tab={activeTab}
              userRole={user?.role ?? 'parent'}
              onPress={() =>
                router.push({
                  pathname: '/(screens)/session-detail',
                  params: { sessionId: item.id },
                })
              }
              onCancel={() =>
                router.push({
                  pathname: '/(screens)/cancel-session',
                  params: { sessionId: item.id },
                })
              }
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.lg,
  },
  headerTitle: {
    ...theme.typography.h1,
    color: theme.colors.textPrimary,
  },
  filterTabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.lg,
  },
  filterTab: {
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterTabText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  filterTabTextActive: {
    color: theme.colors.surface,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  listContentEmpty: {
    flex: 1,
  },
  separator: {
    height: theme.spacing.md,
  },
  // Card
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    ...theme.shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  avatarContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...theme.typography.h3,
    color: theme.colors.primary,
    fontSize: 18,
  },
  cardHeaderInfo: {
    flex: 1,
  },
  cardName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  cardSubject: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  cardDivider: {
    height: 1,
    backgroundColor: theme.colors.divider,
    marginVertical: theme.spacing.md,
  },
  cardDetails: {
    gap: theme.spacing.sm,
  },
  cardDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  cardDetailText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  cardPriceRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: theme.spacing.xs,
  },
  cardPrice: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '700',
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: '#FEF3C7',
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  pendingBannerText: {
    ...theme.typography.bodySmall,
    color: theme.colors.warning,
    fontWeight: '500',
  },
  pendingNote: {
    marginTop: theme.spacing.sm,
  },
  pendingNoteText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  cancelButton: {
    marginTop: theme.spacing.md,
    borderWidth: 1.5,
    borderColor: theme.colors.error,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
  },
  cancelButtonText: {
    ...theme.typography.button,
    color: theme.colors.error,
    fontSize: 14,
  },
  receiptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  receiptButtonText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  // Empty state
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['3xl'],
    gap: theme.spacing.md,
  },
  emptyTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
});
