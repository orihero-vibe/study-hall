import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { BackButton } from '../../src/components';
import { messageEndpoints, type MessageThread } from '../../src/api/endpoints/messages';

function formatThreadTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMins < 1) return 'now';
  if (diffMins < 60) return `${diffMins}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface ThreadRowProps {
  thread: MessageThread;
  onPress: () => void;
}

function ThreadRow({ thread, onPress }: ThreadRowProps) {
  const avatarLetter = thread.other_user_name.charAt(0).toUpperCase();

  return (
    <TouchableOpacity style={styles.threadRow} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.avatarContainer}>
        <Text style={styles.avatarText}>{avatarLetter}</Text>
        {thread.unread_count > 0 && (
          <View style={styles.unreadDot} />
        )}
      </View>

      <View style={styles.threadInfo}>
        <View style={styles.threadTopRow}>
          <Text
            style={[
              styles.threadName,
              thread.unread_count > 0 && styles.threadNameUnread,
            ]}
            numberOfLines={1}
          >
            {thread.other_user_name}
          </Text>
          <Text style={styles.threadTime}>
            {formatThreadTime(thread.last_message_at)}
          </Text>
        </View>

        <Text style={styles.threadSubject} numberOfLines={1}>
          {thread.subject}
        </Text>

        <View style={styles.threadBottomRow}>
          <Text
            style={[
              styles.threadPreview,
              thread.unread_count > 0 && styles.threadPreviewUnread,
            ]}
            numberOfLines={1}
          >
            {thread.last_message ?? 'No messages yet'}
          </Text>
          {thread.unread_count > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>
                {thread.unread_count > 99 ? '99+' : thread.unread_count}
              </Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function ConversationListScreen() {
  const router = useRouter();

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['message-threads'],
    queryFn: () => messageEndpoints.listThreads(),
    refetchInterval: 30_000,
  });

  const threads = data?.data ?? [];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <Text style={styles.topBarTitle}>Messages</Text>
        <View style={styles.topBarRight} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(item) => item.session_id}
          renderItem={({ item }) => (
            <ThreadRow
              thread={item}
              onPress={() =>
                router.push({
                  pathname: '/(screens)/messages',
                  params: { sessionId: item.session_id },
                })
              }
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={[
            styles.listContent,
            threads.length === 0 && styles.listContentEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons
                name="chatbubbles-outline"
                size={56}
                color={theme.colors.border}
              />
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptySubtitle}>
                Messages from your sessions will appear here.
              </Text>
            </View>
          }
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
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
  listContent: {
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing['4xl'],
    backgroundColor: theme.colors.surface,
  },
  listContentEmpty: {
    flex: 1,
  },
  separator: {
    height: 1,
    backgroundColor: theme.colors.divider,
    marginLeft: 72 + theme.spacing.lg,
  },
  // Thread row
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  avatarContainer: {
    position: 'relative',
    width: 52,
    height: 52,
  },
  avatarText: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.sectionBg,
    textAlign: 'center',
    ...theme.typography.h3,
    lineHeight: 52,
    color: theme.colors.primary,
    fontSize: 20,
  },
  unreadDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.colors.primary,
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  threadInfo: {
    flex: 1,
    gap: 2,
  },
  threadTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  threadName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
    flex: 1,
  },
  threadNameUnread: {
    fontWeight: '700',
  },
  threadTime: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    marginLeft: theme.spacing.sm,
  },
  threadSubject: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  threadBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  threadPreview: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  threadPreviewUnread: {
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  unreadBadge: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.pill,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    fontWeight: '700',
    fontSize: 11,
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
