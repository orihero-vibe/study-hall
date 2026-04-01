import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { AuthProvider, useAuth } from '../src/contexts/AuthContext';
import {
  registerForPushNotifications,
  addNotificationResponseListener,
  addNotificationReceivedListener,
  type NotificationData,
} from '../src/services/notifications';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  },
});

function PushNotificationSetup() {
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const responseListenerRef = useRef<Notifications.Subscription | null>(null);
  const receivedListenerRef = useRef<Notifications.Subscription | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user) return;

    // Register for push notifications
    void registerForPushNotifications(user.id);

    // Handle tapping a notification (background/killed state)
    responseListenerRef.current = addNotificationResponseListener(
      (data: NotificationData, sessionId?: string) => {
        if (sessionId) {
          router.push({
            pathname: '/(screens)/session-detail',
            params: { sessionId },
          });
        } else if (data.type === 'new_message' && data.session_id) {
          router.push({
            pathname: '/(screens)/messages',
            params: { sessionId: data.session_id },
          });
        }
      }
    );

    // Handle foreground notifications
    receivedListenerRef.current = addNotificationReceivedListener((_notification) => {
      // Notification is shown automatically via setNotificationHandler
      // Invalidate relevant queries
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ['message-threads'] });
    });

    return () => {
      responseListenerRef.current?.remove();
      receivedListenerRef.current?.remove();
    };
  }, [isAuthenticated, user, router]);

  return null;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <PushNotificationSetup />
          <StatusBar style="auto" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(screens)" />
          </Stack>
        </AuthProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
