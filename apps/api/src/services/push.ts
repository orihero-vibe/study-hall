import db from '../db.js';

// firebase-admin is imported lazily so the app can start in dev mode without
// FIREBASE_SERVICE_ACCOUNT_JSON being set.
let messagingInstance: import('firebase-admin/messaging').Messaging | null = null;

async function getMessaging(): Promise<import('firebase-admin/messaging').Messaging | null> {
  if (messagingInstance) return messagingInstance;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) return null;

  try {
    const { initializeApp, getApps, cert } = await import('firebase-admin/app');
    const { getMessaging } = await import('firebase-admin/messaging');

    if (getApps().length === 0) {
      const serviceAccount = JSON.parse(serviceAccountJson) as Record<string, unknown>;
      initializeApp({ credential: cert(serviceAccount) });
    }

    messagingInstance = getMessaging();
    return messagingInstance;
  } catch (err) {
    console.error('[push] Failed to initialize Firebase Admin:', err);
    return null;
  }
}

/**
 * Send a push notification to all registered devices for a user.
 *
 * In development (no FIREBASE_SERVICE_ACCOUNT_JSON), the notification is
 * only logged to console.
 */
export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  // Look up all push tokens for this user (synchronous DB call)
  const tokens = db
    .prepare('SELECT token, platform FROM push_tokens WHERE user_id = ?')
    .all(userId) as Array<{ token: string; platform: string }>;

  if (tokens.length === 0) {
    // No registered devices — nothing to do
    return;
  }

  const messaging = await getMessaging();

  if (!messaging) {
    // Dev mode — log instead of sending
    console.log('[push:dev] Would send push notification:', {
      userId,
      title,
      body,
      data,
      tokens: tokens.map((t) => ({ platform: t.platform, token: t.token.slice(0, 8) + '...' })),
    });
    return;
  }

  // Send to all tokens; use sendEachForMulticast to handle partial failures
  const tokenStrings = tokens.map((t) => t.token);

  try {
    const response = await messaging.sendEachForMulticast({
      tokens: tokenStrings,
      notification: { title, body },
      data: data ?? {},
    });

    // Remove tokens that FCM reports as invalid/unregistered
    response.responses.forEach((result, index) => {
      if (!result.success) {
        const code = result.error?.code;
        if (
          code === 'messaging/invalid-registration-token' ||
          code === 'messaging/registration-token-not-registered'
        ) {
          const staleToken = tokenStrings[index];
          db.prepare('DELETE FROM push_tokens WHERE token = ?').run(staleToken);
          console.log(`[push] Removed stale token for user ${userId}`);
        } else {
          console.error(`[push] Failed to send to token ${index} for user ${userId}:`, result.error);
        }
      }
    });

    const successCount = response.responses.filter((r) => r.success).length;
    console.log(`[push] Sent to ${successCount}/${tokenStrings.length} devices for user ${userId}`);
  } catch (err) {
    console.error(`[push] sendEachForMulticast error for user ${userId}:`, err);
  }
}
