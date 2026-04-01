import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { initializeDatabase } from './db-init.js';
import { attachWebSocketServer } from './websocket/server.js';
import { startAutoCancelJob, startAutoCompleteJob } from './jobs/autoCancelSessions.js';
import { startPayoutJobs } from './jobs/processPayouts.js';

const PORT = process.env.PORT ?? 3000;

// Initialize database and apply schema if needed
initializeDatabase();

// Create HTTP server so WebSocket can share the same port
const server = http.createServer(app);

// Attach WebSocket server (Phase 4 — no-op stub for now)
attachWebSocketServer(server);

server.listen(PORT, () => {
  console.log(`StudyHall API running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV ?? 'development'}`);
  console.log(`Health: http://localhost:${PORT}/health`);

  // Background jobs
  startAutoCancelJob();
  startAutoCompleteJob();
  startPayoutJobs();
});
