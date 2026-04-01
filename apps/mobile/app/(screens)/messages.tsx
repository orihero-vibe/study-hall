import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, useRef, useEffect, useCallback } from 'react';
import { theme } from '../../src/theme';
import { BackButton } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';
import { messageEndpoints } from '../../src/api/endpoints/messages';
import { api } from '../../src/api/client';
import { useAuth } from '../../src/contexts/AuthContext';
import type { Message } from '@studyhall/shared';

const MAX_CHARS = 1000;
const WS_BASE = __DEV__ ? 'ws://10.0.2.2:3000' : 'wss://api.studyhall.app';

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateSeparator(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'TODAY';
  if (date.toDateString() === yesterday.toDateString()) return 'YESTERDAY';
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function shouldShowDateSeparator(messages: Message[], index: number): boolean {
  if (index === 0) return true;
  const current = new Date(messages[index].sent_at).toDateString();
  const previous = new Date(messages[index - 1].sent_at).toDateString();
  return current !== previous;
}

interface MessageBubbleProps {
  message: Message;
  isMine: boolean;
  showAvatar: boolean;
  senderInitial: string;
}

function MessageBubble({ message, isMine, showAvatar, senderInitial }: MessageBubbleProps) {
  return (
    <View style={[styles.messageBubbleRow, isMine && styles.messageBubbleRowMine]}>
      {!isMine && (
        <View style={styles.messageAvatar}>
          {showAvatar ? (
            <Text style={styles.messageAvatarText}>{senderInitial}</Text>
          ) : (
            <View style={styles.messageAvatarSpacer} />
          )}
        </View>
      )}
      <View style={styles.messageBubbleColumn}>
        <View
          style={[
            styles.messageBubble,
            isMine ? styles.messageBubbleMine : styles.messageBubbleTheirs,
          ]}
        >
          <Text
            style={[
              styles.messageBubbleText,
              isMine ? styles.messageBubbleTextMine : styles.messageBubbleTextTheirs,
            ]}
          >
            {message.content}
          </Text>
        </View>
        <Text style={[styles.messageTime, isMine && styles.messageTimeMine]}>
          {formatMessageTime(message.sent_at)}
        </Text>
      </View>
    </View>
  );
}

export default function MessagesScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingMessagesRef = useRef<string[]>([]);

  const { data: sessionData } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => sessionEndpoints.getById(sessionId),
    enabled: !!sessionId,
  });

  const {
    data: messagesData,
    isLoading: messagesLoading,
  } = useQuery({
    queryKey: ['messages', sessionId],
    queryFn: () => messageEndpoints.listMessages(sessionId),
    enabled: !!sessionId,
    refetchInterval: 30_000,
  });

  const messages = messagesData?.data ?? [];
  const session = sessionData?.data;

  const isSessionComplete =
    session?.status === 'completed' || session?.status === 'cancelled';

  const otherPersonName =
    user?.role === 'tutor' ? session?.student_name : session?.tutor_name;

  // WebSocket connection
  useEffect(() => {
    if (!sessionId) return;

    const connectWs = async () => {
      const token = await api.getToken();
      if (!token) return;

      const ws = new WebSocket(`${WS_BASE}/ws/sessions/${sessionId}?token=${token}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsOffline(false);
        // Flush pending messages
        const pending = pendingMessagesRef.current;
        pendingMessagesRef.current = [];
        pending.forEach((content) => {
          ws.send(JSON.stringify({ type: 'message', content }));
        });
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as { type: string; message?: Message };
          if (data.type === 'message' && data.message) {
            queryClient.setQueryData(
              ['messages', sessionId],
              (old: { data: Message[] } | undefined) => {
                if (!old) return old;
                const exists = old.data.some((m) => m.id === data.message!.id);
                if (exists) return old;
                return { ...old, data: [...old.data, data.message!] };
              }
            );
          }
        } catch {
          // Ignore malformed messages
        }
      };

      ws.onerror = () => {
        setIsOffline(true);
      };

      ws.onclose = () => {
        setIsOffline(true);
        wsRef.current = null;
      };
    };

    connectWs();

    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [sessionId, queryClient]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages.length]);

  const handleSend = useCallback(async () => {
    const content = inputText.trim();
    if (!content || isSending) return;

    setInputText('');
    setIsSending(true);

    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'message', content }));
        // Optimistic update
        const optimisticMessage: Message = {
          id: `optimistic-${Date.now()}`,
          session_id: sessionId,
          sender_id: user?.id ?? '',
          content,
          sent_at: new Date().toISOString(),
          delivered_at: null,
          read_at: null,
        };
        queryClient.setQueryData(
          ['messages', sessionId],
          (old: { data: Message[] } | undefined) => {
            if (!old) return old;
            return { ...old, data: [...old.data, optimisticMessage] };
          }
        );
      } else {
        // Fall back to REST API
        if (isOffline) {
          pendingMessagesRef.current.push(content);
        } else {
          await messageEndpoints.send(sessionId, { content });
          queryClient.invalidateQueries({ queryKey: ['messages', sessionId] });
        }
      }
    } catch {
      setInputText(content);
    } finally {
      setIsSending(false);
    }
  }, [inputText, isSending, sessionId, user?.id, queryClient, isOffline]);

  const renderMessage = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      const isMine = item.sender_id === user?.id;
      const showSeparator = shouldShowDateSeparator(messages, index);
      const showAvatar =
        !isMine && (index === 0 || messages[index - 1]?.sender_id !== item.sender_id);

      return (
        <>
          {showSeparator && (
            <View style={styles.dateSeparator}>
              <View style={styles.dateSeparatorLine} />
              <Text style={styles.dateSeparatorText}>
                {formatDateSeparator(item.sent_at)}
              </Text>
              <View style={styles.dateSeparatorLine} />
            </View>
          )}
          <MessageBubble
            message={item}
            isMine={isMine}
            showAvatar={showAvatar}
            senderInitial={(otherPersonName ?? 'T').charAt(0).toUpperCase()}
          />
        </>
      );
    },
    [messages, user?.id, otherPersonName]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header banner */}
      <View style={styles.headerBanner}>
        <BackButton color={theme.colors.surface} />
        <View style={styles.headerInfo}>
          <Text style={styles.headerName} numberOfLines={1}>
            {otherPersonName ?? 'Loading...'}
          </Text>
          {session && (
            <>
              <Text style={styles.headerSubject}>{session.subject}</Text>
              <Text style={styles.headerDetail}>
                {new Date(session.scheduled_start).toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })} • {session.location_name}
              </Text>
            </>
          )}
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* Offline banner */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <Ionicons name="wifi-outline" size={14} color={theme.colors.warning} />
            <Text style={styles.offlineBannerText}>
              You're offline. Messages will send when reconnected.
            </Text>
          </View>
        )}

        {/* Archived banner */}
        {isSessionComplete && (
          <View style={styles.archivedBanner}>
            <Ionicons name="archive-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.archivedBannerText}>
              This conversation has been archived
            </Text>
          </View>
        )}

        {/* Messages */}
        {messagesLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="chatbubbles-outline" size={56} color={theme.colors.border} />
            <Text style={styles.emptyText}>
              No messages yet. Send a message to coordinate your session details with{' '}
              {otherPersonName ?? 'your tutor'}.
            </Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messagesList}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() =>
              flatListRef.current?.scrollToEnd({ animated: false })
            }
          />
        )}

        {/* Input bar */}
        {!isSessionComplete && (
          <View style={styles.inputBar}>
            <TextInput
              style={styles.textInput}
              value={inputText}
              onChangeText={(text) => {
                if (text.length <= MAX_CHARS) setInputText(text);
              }}
              placeholder="Type a message..."
              placeholderTextColor={theme.colors.textTertiary}
              multiline
              maxLength={MAX_CHARS}
              returnKeyType="default"
            />
            <View style={styles.inputBarRight}>
              <Text
                style={[
                  styles.charCount,
                  inputText.length >= MAX_CHARS * 0.9 && styles.charCountWarning,
                ]}
              >
                {inputText.length} / {MAX_CHARS}
              </Text>
              <TouchableOpacity
                style={[
                  styles.sendButton,
                  (!inputText.trim() || isSending) && styles.sendButtonDisabled,
                ]}
                onPress={handleSend}
                disabled={!inputText.trim() || isSending}
                activeOpacity={0.8}
              >
                {isSending ? (
                  <ActivityIndicator size="small" color={theme.colors.surface} />
                ) : (
                  <Ionicons name="arrow-up" size={20} color={theme.colors.surface} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  // Header
  headerBanner: {
    backgroundColor: theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  headerInfo: {
    flex: 1,
    gap: 2,
  },
  headerName: {
    ...theme.typography.body,
    color: theme.colors.surface,
    fontWeight: '700',
  },
  headerSubject: {
    ...theme.typography.bodySmall,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '600',
  },
  headerDetail: {
    ...theme.typography.caption,
    color: 'rgba(255,255,255,0.7)',
  },
  // Banners
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  offlineBannerText: {
    ...theme.typography.caption,
    color: '#92400E',
    flex: 1,
  },
  archivedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.divider,
    paddingVertical: theme.spacing.sm,
  },
  archivedBannerText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  // Messages
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['3xl'],
    gap: theme.spacing.lg,
  },
  emptyText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  messagesList: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.lg,
    gap: 4,
  },
  // Date separator
  dateSeparator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  dateSeparatorLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.divider,
  },
  dateSeparatorText: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  // Message bubbles
  messageBubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 4,
    gap: theme.spacing.sm,
  },
  messageBubbleRowMine: {
    flexDirection: 'row-reverse',
  },
  messageAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  messageAvatarText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '700',
  },
  messageAvatarSpacer: {
    width: 28,
  },
  messageBubbleColumn: {
    maxWidth: '72%',
    gap: 2,
  },
  messageBubble: {
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  messageBubbleMine: {
    backgroundColor: theme.colors.chatSent,
    borderBottomRightRadius: theme.borderRadius.sm,
  },
  messageBubbleTheirs: {
    backgroundColor: theme.colors.chatReceived,
    borderBottomLeftRadius: theme.borderRadius.sm,
  },
  messageBubbleText: {
    ...theme.typography.body,
    lineHeight: 22,
  },
  messageBubbleTextMine: {
    color: theme.colors.surface,
  },
  messageBubbleTextTheirs: {
    color: theme.colors.textPrimary,
  },
  messageTime: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    marginLeft: theme.spacing.xs,
  },
  messageTimeMine: {
    textAlign: 'right',
    marginRight: theme.spacing.xs,
    marginLeft: 0,
  },
  // Input bar
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    paddingBottom: Platform.OS === 'ios' ? theme.spacing.xl : theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  textInput: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    backgroundColor: theme.colors.background,
    borderRadius: theme.borderRadius.xl,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.md,
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  inputBarRight: {
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  charCount: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    fontSize: 10,
  },
  charCountWarning: {
    color: theme.colors.warning,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: theme.colors.textTertiary,
  },
});
