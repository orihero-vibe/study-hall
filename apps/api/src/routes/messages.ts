import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { sendMessageSchema } from '@studyhall/shared';
import db from '../db.js';
import { broadcastToRoom, getConnectedUserIds } from '../websocket/server.js';
import { sendPushNotification } from '../services/push.js';
import type { Message } from '@studyhall/shared';

const router = Router();

// ---------------------------------------------------------------------------
// Helper types
// ---------------------------------------------------------------------------

interface SessionRow {
  id: string;
  parent_id: string;
  tutor_id: string;
  parent_name: string;
  tutor_name: string;
}

interface MessageRow extends Message {
  // same shape as the DB row
}

interface ConversationRow {
  session_id: string;
  parent_id: string;
  tutor_id: string;
  parent_name: string;
  tutor_name: string;
  last_content: string | null;
  last_sent_at: string | null;
  unread_count: number;
}

// ---------------------------------------------------------------------------
// GET /messages/sessions/:sessionId
// ---------------------------------------------------------------------------

router.get('/sessions/:sessionId', authenticate, (req: Request, res: Response): void => {
  const { sessionId } = req.params;
  const userId = req.user!.id;
  const userRole = req.user!.role;

  // Verify the caller is the parent, tutor, or an admin for this session
  const session = db
    .prepare('SELECT id, parent_id, tutor_id FROM sessions WHERE id = ?')
    .get(sessionId) as { id: string; parent_id: string; tutor_id: string } | undefined;

  if (!session) {
    res.status(404).json({ success: false, error: 'Session not found' });
    return;
  }

  if (
    userRole !== 'admin' &&
    session.parent_id !== userId &&
    session.tutor_id !== userId
  ) {
    res.status(403).json({ success: false, error: 'Access denied' });
    return;
  }

  // Fetch all messages ordered oldest-first
  const messages = db
    .prepare(
      `SELECT id, session_id, sender_id, content, sent_at, delivered_at, read_at
       FROM messages
       WHERE session_id = ?
       ORDER BY sent_at ASC`,
    )
    .all(sessionId) as MessageRow[];

  // Mark messages sent by the other party as delivered (if not already)
  const now = new Date().toISOString();
  const markDelivered = db.prepare(
    `UPDATE messages
     SET delivered_at = ?
     WHERE session_id = ?
       AND sender_id != ?
       AND delivered_at IS NULL`,
  );
  markDelivered.run(now, sessionId, userId);

  // Reflect the delivery timestamp in the returned payload
  const result = messages.map((m) => {
    if (m.sender_id !== userId && !m.delivered_at) {
      return { ...m, delivered_at: now };
    }
    return m;
  });

  res.json({ success: true, messages: result });
});

// ---------------------------------------------------------------------------
// POST /messages/sessions/:sessionId
// ---------------------------------------------------------------------------

router.post(
  '/sessions/:sessionId',
  authenticate,
  validate(sendMessageSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { sessionId } = req.params;
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { content } = req.body as { content: string };

    // Verify the caller belongs to this session
    const session = db
      .prepare(
        `SELECT s.id, s.parent_id, s.tutor_id,
                pu.full_name AS parent_name,
                tu.full_name AS tutor_name
         FROM sessions s
         JOIN users pu ON pu.id = s.parent_id
         JOIN users tu ON tu.id = s.tutor_id
         WHERE s.id = ?`,
      )
      .get(sessionId) as SessionRow | undefined;

    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    if (
      userRole !== 'admin' &&
      session.parent_id !== userId &&
      session.tutor_id !== userId
    ) {
      res.status(403).json({ success: false, error: 'Access denied' });
      return;
    }

    const now = new Date().toISOString();
    const messageId = crypto.randomUUID();

    // Insert the message (synchronous — better-sqlite3)
    db.prepare(
      `INSERT INTO messages (id, session_id, sender_id, content, sent_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(messageId, sessionId, userId, content, now);

    const message: Message = {
      id: messageId,
      session_id: sessionId,
      sender_id: userId,
      content,
      sent_at: now,
      delivered_at: null,
      read_at: null,
    };

    // Broadcast real-time message to all sockets in the session room
    broadcastToRoom(sessionId, { type: 'new_message', message });

    // Determine the recipient (the party that is NOT the sender)
    const recipientId =
      userId === session.parent_id ? session.tutor_id : session.parent_id;

    // Send push notification only if the recipient is NOT currently connected via WS
    const connectedIds = getConnectedUserIds(sessionId);
    if (!connectedIds.has(recipientId)) {
      const senderName =
        userId === session.parent_id ? session.parent_name : session.tutor_name;

      await sendPushNotification(
        recipientId,
        `New message from ${senderName}`,
        content.length > 100 ? content.slice(0, 97) + '...' : content,
        { session_id: sessionId, message_id: messageId, type: 'new_message' },
      );
    }

    res.status(201).json({ success: true, message });
  },
);

// ---------------------------------------------------------------------------
// GET /messages/conversations
// ---------------------------------------------------------------------------

router.get('/conversations', authenticate, (req: Request, res: Response): void => {
  const userId = req.user!.id;
  const userRole = req.user!.role;

  let rows: ConversationRow[];

  if (userRole === 'parent') {
    rows = db
      .prepare(
        `SELECT
           s.id          AS session_id,
           s.parent_id,
           s.tutor_id,
           pu.full_name  AS parent_name,
           tu.full_name  AS tutor_name,
           last_msg.content   AS last_content,
           last_msg.sent_at   AS last_sent_at,
           COALESCE(unread.cnt, 0) AS unread_count
         FROM sessions s
         JOIN users pu ON pu.id = s.parent_id
         JOIN users tu ON tu.id = s.tutor_id
         -- Only sessions that have at least one message
         INNER JOIN (
           SELECT session_id, content, sent_at
           FROM messages m1
           WHERE sent_at = (
             SELECT MAX(m2.sent_at) FROM messages m2 WHERE m2.session_id = m1.session_id
           )
         ) last_msg ON last_msg.session_id = s.id
         LEFT JOIN (
           SELECT session_id, COUNT(*) AS cnt
           FROM messages
           WHERE sender_id != ? AND read_at IS NULL
           GROUP BY session_id
         ) unread ON unread.session_id = s.id
         WHERE s.parent_id = ?
         ORDER BY last_msg.sent_at DESC`,
      )
      .all(userId, userId) as ConversationRow[];
  } else if (userRole === 'tutor') {
    rows = db
      .prepare(
        `SELECT
           s.id          AS session_id,
           s.parent_id,
           s.tutor_id,
           pu.full_name  AS parent_name,
           tu.full_name  AS tutor_name,
           last_msg.content   AS last_content,
           last_msg.sent_at   AS last_sent_at,
           COALESCE(unread.cnt, 0) AS unread_count
         FROM sessions s
         JOIN users pu ON pu.id = s.parent_id
         JOIN users tu ON tu.id = s.tutor_id
         INNER JOIN (
           SELECT session_id, content, sent_at
           FROM messages m1
           WHERE sent_at = (
             SELECT MAX(m2.sent_at) FROM messages m2 WHERE m2.session_id = m1.session_id
           )
         ) last_msg ON last_msg.session_id = s.id
         LEFT JOIN (
           SELECT session_id, COUNT(*) AS cnt
           FROM messages
           WHERE sender_id != ? AND read_at IS NULL
           GROUP BY session_id
         ) unread ON unread.session_id = s.id
         WHERE s.tutor_id = ?
         ORDER BY last_msg.sent_at DESC`,
      )
      .all(userId, userId) as ConversationRow[];
  } else {
    // Admin sees all conversations
    rows = db
      .prepare(
        `SELECT
           s.id          AS session_id,
           s.parent_id,
           s.tutor_id,
           pu.full_name  AS parent_name,
           tu.full_name  AS tutor_name,
           last_msg.content   AS last_content,
           last_msg.sent_at   AS last_sent_at,
           0 AS unread_count
         FROM sessions s
         JOIN users pu ON pu.id = s.parent_id
         JOIN users tu ON tu.id = s.tutor_id
         INNER JOIN (
           SELECT session_id, content, sent_at
           FROM messages m1
           WHERE sent_at = (
             SELECT MAX(m2.sent_at) FROM messages m2 WHERE m2.session_id = m1.session_id
           )
         ) last_msg ON last_msg.session_id = s.id
         ORDER BY last_msg.sent_at DESC`,
      )
      .all() as ConversationRow[];
  }

  const conversations = rows.map((row) => {
    const otherPartyName =
      userId === row.parent_id ? row.tutor_name : row.parent_name;
    const otherPartyId =
      userId === row.parent_id ? row.tutor_id : row.parent_id;

    return {
      session_id: row.session_id,
      other_party_id: otherPartyId,
      other_party_name: otherPartyName,
      last_message: row.last_content
        ? {
            content: row.last_content,
            sent_at: row.last_sent_at,
          }
        : null,
      unread_count: row.unread_count,
    };
  });

  res.json({ success: true, conversations });
});

// ---------------------------------------------------------------------------
// PATCH /messages/:messageId/read
// ---------------------------------------------------------------------------

router.patch('/:messageId/read', authenticate, (req: Request, res: Response): void => {
  const { messageId } = req.params;
  const userId = req.user!.id;

  const message = db
    .prepare(
      `SELECT m.id, m.session_id, m.sender_id, m.read_at,
              s.parent_id, s.tutor_id
       FROM messages m
       JOIN sessions s ON s.id = m.session_id
       WHERE m.id = ?`,
    )
    .get(messageId) as
    | (Message & { parent_id: string; tutor_id: string })
    | undefined;

  if (!message) {
    res.status(404).json({ success: false, error: 'Message not found' });
    return;
  }

  // Only the recipient (non-sender) can mark as read
  if (message.sender_id === userId) {
    res.status(403).json({ success: false, error: 'Sender cannot mark their own message as read' });
    return;
  }

  // The caller must be either the parent or tutor of this session
  if (message.parent_id !== userId && message.tutor_id !== userId) {
    res.status(403).json({ success: false, error: 'Access denied' });
    return;
  }

  if (message.read_at) {
    // Already read — idempotent success
    res.json({ success: true });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE messages SET read_at = ? WHERE id = ?').run(now, messageId);

  // Notify the sender via WebSocket that their message was read
  broadcastToRoom(message.session_id, {
    type: 'message_read',
    messageId,
    readAt: now,
    readBy: userId,
  });

  res.json({ success: true });
});

export default router;
