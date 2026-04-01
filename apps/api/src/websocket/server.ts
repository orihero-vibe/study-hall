import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import jwt from 'jsonwebtoken';
import url from 'url';
import db from '../db.js';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
}

interface AuthenticatedSocket extends WebSocket {
  userId: string;
  role: string;
  sessionRooms: Set<string>;
}

interface IncomingMessage {
  type: 'join_session' | 'leave_session' | 'typing';
  sessionId?: string;
}

// Global room map: sessionId → Set of connected sockets
const rooms = new Map<string, Set<AuthenticatedSocket>>();

/**
 * Broadcast a message to all sockets in a room, optionally excluding the sender.
 */
export function broadcastToRoom(
  sessionId: string,
  payload: Record<string, unknown>,
  exclude?: AuthenticatedSocket,
): void {
  const room = rooms.get(sessionId);
  if (!room) return;
  const data = JSON.stringify(payload);
  for (const client of room) {
    if (client !== exclude && client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

/**
 * Returns the set of userIds currently connected to a session room.
 */
export function getConnectedUserIds(sessionId: string): Set<string> {
  const room = rooms.get(sessionId);
  if (!room) return new Set();
  const ids = new Set<string>();
  for (const socket of room) {
    ids.add(socket.userId);
  }
  return ids;
}

function joinRoom(
  ws: AuthenticatedSocket,
  sessionId: string,
): void {
  if (!rooms.has(sessionId)) {
    rooms.set(sessionId, new Set());
  }
  rooms.get(sessionId)!.add(ws);
  ws.sessionRooms.add(sessionId);
}

function leaveRoom(
  ws: AuthenticatedSocket,
  sessionId: string,
): void {
  const room = rooms.get(sessionId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(sessionId);
    }
  }
  ws.sessionRooms.delete(sessionId);
}

function isUserInSession(userId: string, sessionId: string): boolean {
  const session = db
    .prepare('SELECT id FROM sessions WHERE id = ? AND (parent_id = ? OR tutor_id = ?)')
    .get(sessionId, userId, userId);
  return !!session;
}

export function attachWebSocketServer(server: Server): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req) => {
    const socket = ws as AuthenticatedSocket;

    // Authenticate via query param: ws://host/ws?token=<JWT>
    const parsed = url.parse(req.url ?? '', true);
    const token = parsed.query['token'];

    if (!token || typeof token !== 'string') {
      socket.close(4001, 'Unauthorized');
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      socket.close(4500, 'Server configuration error');
      return;
    }

    try {
      const payload = jwt.verify(token, secret) as JwtPayload;
      socket.userId = payload.sub;
      socket.role = payload.role;
      socket.sessionRooms = new Set();
    } catch {
      socket.close(4001, 'Unauthorized');
      return;
    }

    socket.on('message', (data) => {
      let msg: IncomingMessage;
      try {
        msg = JSON.parse(data.toString()) as IncomingMessage;
      } catch {
        socket.send(JSON.stringify({ type: 'error', error: 'Invalid JSON' }));
        return;
      }

      if (msg.type === 'join_session') {
        const sessionId = msg.sessionId;
        if (!sessionId) {
          socket.send(JSON.stringify({ type: 'error', error: 'sessionId required' }));
          return;
        }
        // Verify the user belongs to this session (or is admin)
        if (socket.role !== 'admin' && !isUserInSession(socket.userId, sessionId)) {
          socket.send(JSON.stringify({ type: 'error', error: 'Not authorized for this session' }));
          return;
        }
        joinRoom(socket, sessionId);
        socket.send(JSON.stringify({ type: 'joined', sessionId }));
      }

      if (msg.type === 'leave_session') {
        const sessionId = msg.sessionId;
        if (!sessionId) return;
        leaveRoom(socket, sessionId);
        socket.send(JSON.stringify({ type: 'left', sessionId }));
      }

      if (msg.type === 'typing') {
        const sessionId = msg.sessionId;
        if (!sessionId) return;
        broadcastToRoom(
          sessionId,
          { type: 'typing', userId: socket.userId, sessionId },
          socket,
        );
      }
    });

    socket.on('close', () => {
      // Remove from all rooms on disconnect
      for (const sessionId of [...socket.sessionRooms]) {
        leaveRoom(socket, sessionId);
      }
    });

    socket.on('error', (err) => {
      console.error(`[ws] Socket error for user ${socket.userId}:`, err.message);
    });
  });

  console.log('[ws] WebSocket server attached at /ws');
}
