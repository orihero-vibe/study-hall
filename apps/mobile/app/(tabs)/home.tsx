import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import { SubjectChip, StatusBadge } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';
import { parentEndpoints } from '../../src/api/endpoints/parents';
import { api } from '../../src/api/client';
import type { SessionStatus, ApiSuccessResponse } from '@studyhall/shared';

const SUBJECT_FILTERS = ['All', 'Math', 'Science', 'English', 'SAT Prep', 'Writing'];

interface TutorSessionRequest {
  id: string;
  student_name: string;
  subject: string;
  scheduled_start: string;
  scheduled_end: string;
  location_name: string;
  parent_name: string;
  status: 'pending_tutor_confirmation';
}

function SessionRequestCard({
  session,
  onAccept,
  onDecline,
}: {
  session: TutorSessionRequest;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <View style={requestCardStyles.card}>
      <View style={requestCardStyles.header}>
        <View style={requestCardStyles.badge}>
          <Text style={requestCardStyles.badgeText}>New Request</Text>
        </View>
        <Text style={requestCardStyles.time}>
          {new Date(session.scheduled_start).toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })}
        </Text>
      </View>
      <Text style={requestCardStyles.student}>{session.student_name}</Text>
      <Text style={requestCardStyles.subject}>{session.subject}</Text>
      <Text style={requestCardStyles.location}>{session.location_name}</Text>
      <View style={requestCardStyles.actions}>
        <TouchableOpacity style={requestCardStyles.acceptBtn} onPress={onAccept} activeOpacity={0.8}>
          <Text style={requestCardStyles.acceptText}>Accept</Text>
        </TouchableOpacity>
        <TouchableOpacity style={requestCardStyles.declineBtn} onPress={onDecline} activeOpacity={0.8}>
          <Text style={requestCardStyles.declineText}>Decline</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const requestCardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.warning,
    ...theme.shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  badge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.pill,
  },
  badgeText: {
    ...theme.typography.caption,
    color: theme.colors.warning,
    fontWeight: '700',
  },
  time: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  student: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: 2,
  },
  subject: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
    marginBottom: 2,
  },
  location: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  acceptBtn: {
    flex: 1,
    height: 40,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: {
    ...theme.typography.bodySmall,
    color: theme.colors.surface,
    fontWeight: '600',
  },
  declineBtn: {
    flex: 1,
    height: 40,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  declineText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
});

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

interface SessionCardProps {
  tutorName: string;
  subject: string;
  scheduledStart: string;
  totalCents: number;
  status: SessionStatus;
  onPress: () => void;
}

function SessionCard({
  tutorName,
  subject,
  scheduledStart,
  totalCents,
  status,
  onPress,
}: SessionCardProps) {
  const initial = tutorName.charAt(0).toUpperCase();

  return (
    <TouchableOpacity style={sessionCardStyles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={sessionCardStyles.row}>
        <View style={sessionCardStyles.avatar}>
          <Text style={sessionCardStyles.avatarText}>{initial}</Text>
        </View>
        <View style={sessionCardStyles.info}>
          <View style={sessionCardStyles.nameRow}>
            <Text style={sessionCardStyles.tutorName}>{tutorName}</Text>
            <StatusBadge status={status} />
          </View>
          <Text style={sessionCardStyles.subject}>{subject}</Text>
          <View style={sessionCardStyles.metaRow}>
            <Ionicons
              name="calendar-outline"
              size={13}
              color={theme.colors.textTertiary}
            />
            <Text style={sessionCardStyles.dateText}>
              {formatSessionDate(scheduledStart)}
            </Text>
          </View>
        </View>
        <Text style={sessionCardStyles.price}>{formatCents(totalCents)}</Text>
      </View>
    </TouchableOpacity>
  );
}

const sessionCardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  avatar: {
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
  },
  info: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tutorName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
    marginRight: theme.spacing.sm,
  },
  subject: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  dateText: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  price: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
});

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const firstName = user?.full_name?.split(' ')[0] ?? 'there';
  const [selectedSubject, setSelectedSubject] = useState('All');
  const queryClient = useQueryClient();

  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: ['sessions', 'upcoming'],
    queryFn: () => sessionEndpoints.list('upcoming'),
    enabled: !!user,
  });

  const { data: studentsData } = useQuery({
    queryKey: ['students'],
    queryFn: () => parentEndpoints.getStudents(),
    enabled: user?.role === 'parent',
  });

  // Tutor: pending session requests
  const { data: requestsData, isLoading: requestsLoading } = useQuery({
    queryKey: ['sessions', 'requests'],
    queryFn: () =>
      api.get<ApiSuccessResponse<{ sessions: TutorSessionRequest[] }>>(
        '/sessions?status=pending_tutor_confirmation&limit=10'
      ),
    enabled: user?.role === 'tutor',
  });

  const acceptMutation = useMutation({
    mutationFn: (sessionId: string) =>
      api.post<ApiSuccessResponse<{ message: string }>>(`/sessions/${sessionId}/accept`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (err: Error) => {
      Alert.alert('Error', err.message ?? 'Failed to accept session.');
    },
  });

  const declineMutation = useMutation({
    mutationFn: (sessionId: string) =>
      api.post<ApiSuccessResponse<{ message: string }>>(`/sessions/${sessionId}/decline`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (err: Error) => {
      Alert.alert('Error', err.message ?? 'Failed to decline session.');
    },
  });

  const pendingRequests = requestsData?.data?.sessions ?? [];

  const upcomingSessions = sessionsData?.data ?? [];
  const hasStudents = (studentsData?.data?.length ?? 0) > 0;

  const filteredSessions =
    selectedSubject === 'All'
      ? upcomingSessions
      : upcomingSessions.filter(
          (s) => s.subject.toLowerCase() === selectedSubject.toLowerCase()
        );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.greeting}>
              {getGreeting()}, {firstName}
            </Text>
            <Text style={styles.greetingSubtitle}>
              {user?.role === 'tutor'
                ? 'Ready for your next session?'
                : 'Find the right tutor for your child today'}
            </Text>
          </View>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>
              {user?.full_name?.charAt(0).toUpperCase() ?? '?'}
            </Text>
          </View>
        </View>

        {/* Search bar */}
        {user?.role === 'parent' ? (
          <TouchableOpacity
            style={styles.searchBar}
            onPress={() => router.push('/(tabs)/find-tutor')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="search-outline"
              size={18}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.searchPlaceholder}>Search tutors or subjects...</Text>
          </TouchableOpacity>
        ) : null}

        {/* Subject filter chips */}
        {user?.role === 'parent' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
            style={styles.chipsScroll}
          >
            {SUBJECT_FILTERS.map((subj) => (
              <SubjectChip
                key={subj}
                label={subj}
                selected={selectedSubject === subj}
                onPress={() => setSelectedSubject(subj)}
                style={styles.chip}
              />
            ))}
          </ScrollView>
        ) : null}

        {/* No students prompt (parent only) */}
        {user?.role === 'parent' && !hasStudents && !sessionsLoading ? (
          <View style={styles.addStudentCard}>
            <Ionicons
              name="people-outline"
              size={32}
              color={theme.colors.primary}
            />
            <Text style={styles.addStudentTitle}>Do you want to add a student?</Text>
            <Text style={styles.addStudentSubtitle}>
              Add your children to start booking tutoring sessions.
            </Text>
            <TouchableOpacity
              style={styles.addStudentBtn}
              onPress={() => router.push('/(screens)/parent-setup')}
              activeOpacity={0.8}
            >
              <Text style={styles.addStudentBtnText}>Add student</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Tutor: Session Requests */}
        {user?.role === 'tutor' && (requestsLoading || pendingRequests.length > 0) ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Session Requests</Text>
              {pendingRequests.length > 0 && (
                <View style={styles.requestsBadge}>
                  <Text style={styles.requestsBadgeText}>{pendingRequests.length}</Text>
                </View>
              )}
            </View>
            {requestsLoading ? (
              <View style={styles.loadingCard}>
                <Text style={styles.loadingText}>Loading requests...</Text>
              </View>
            ) : (
              pendingRequests.map((req) => (
                <SessionRequestCard
                  key={req.id}
                  session={req}
                  onAccept={() => acceptMutation.mutate(req.id)}
                  onDecline={() => declineMutation.mutate(req.id)}
                />
              ))
            )}
          </View>
        ) : null}

        {/* Upcoming Sessions */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Upcoming Sessions</Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/sessions')}>
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>

          {sessionsLoading ? (
            <View style={styles.loadingCard}>
              <Text style={styles.loadingText}>Loading sessions...</Text>
            </View>
          ) : filteredSessions.length > 0 ? (
            filteredSessions.slice(0, 3).map((session) => (
              <SessionCard
                key={session.id}
                tutorName={session.tutor_name}
                subject={session.subject}
                scheduledStart={session.scheduled_start}
                totalCents={session.total_cents}
                status={session.status}
                onPress={() =>
                  router.push({
                    pathname: '/(screens)/session-detail',
                    params: { sessionId: session.id },
                  })
                }
              />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons
                name="calendar-outline"
                size={32}
                color={theme.colors.textTertiary}
              />
              <Text style={styles.emptyText}>No upcoming sessions</Text>
              <Text style={styles.emptySubtext}>
                {user?.role === 'parent'
                  ? 'Book a session to get started'
                  : 'Your confirmed sessions will appear here'}
              </Text>
            </View>
          )}
        </View>

        {/* Find a Tutor CTA for parent */}
        {user?.role === 'parent' ? (
          <TouchableOpacity
            style={styles.ctaCard}
            onPress={() => router.push('/(tabs)/find-tutor')}
            activeOpacity={0.85}
          >
            <View>
              <Text style={styles.ctaTitle}>Find a Tutor</Text>
              <Text style={styles.ctaSubtitle}>Browse 24+ approved tutors</Text>
            </View>
            <View style={styles.ctaIcon}>
              <Ionicons
                name="arrow-forward"
                size={20}
                color={theme.colors.surface}
              />
            </View>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

import { useState } from 'react';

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
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: theme.spacing['2xl'],
  },
  headerLeft: {
    flex: 1,
    marginRight: theme.spacing.lg,
  },
  greeting: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
  },
  greetingSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    ...theme.typography.h3,
    color: theme.colors.primary,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchPlaceholder: {
    ...theme.typography.body,
    color: theme.colors.textTertiary,
  },
  chipsScroll: {
    marginBottom: theme.spacing['2xl'],
  },
  chipsRow: {
    paddingRight: theme.spacing.lg,
  },
  chip: {
    marginBottom: 0,
  },
  addStudentCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
    gap: theme.spacing.sm,
  },
  addStudentTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  addStudentSubtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  addStudentBtn: {
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing['2xl'],
    paddingVertical: theme.spacing.md,
  },
  addStudentBtnText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
  section: {
    marginBottom: theme.spacing['2xl'],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.lg,
  },
  sectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  seeAllText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  requestsBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: theme.colors.warning,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  requestsBadgeText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    fontWeight: '700',
  },
  loadingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    ...theme.shadows.card,
  },
  loadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textTertiary,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    gap: theme.spacing.sm,
    ...theme.shadows.card,
  },
  emptyText: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  emptySubtext: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  ctaCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...theme.shadows.card,
  },
  ctaTitle: {
    ...theme.typography.h3,
    color: theme.colors.surface,
    marginBottom: theme.spacing.xs,
  },
  ctaSubtitle: {
    ...theme.typography.bodySmall,
    color: 'rgba(255,255,255,0.75)',
  },
  ctaIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
