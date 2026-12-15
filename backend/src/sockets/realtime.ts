import type { Server } from 'socket.io';
import { env } from '../config/env';

// Keep the Redis client/adapter types behind a narrow boundary. Their deeply
// generic declaration graphs slow the backend TypeScript build significantly;
// runtime API compatibility is covered by the pinned redis/adapter packages.
const { createAdapter } = require('@socket.io/redis-adapter') as {
  createAdapter: (publisher: any, subscriber: any) => any;
};
const { createClient } = require('redis') as {
  createClient: (options: { url: string }) => any;
};

let ioRef: Server | null = null;
let adapterFor: Server | null = null;
let adapterPromise: Promise<void> | null = null;
let adapterAttached = false;
let warnedNoRedis = false;

function configureRedisAdapter(io: Server): Promise<void> {
  if (!env.redisUrl) {
    if (env.isVercel && !warnedNoRedis) {
      warnedNoRedis = true;
      console.warn(
        '[realtime] REDIS_URL is not configured; Socket.IO room events are local to one function instance.'
      );
    }
    return Promise.resolve();
  }

  if (adapterFor === io && adapterAttached) return Promise.resolve();
  if (adapterFor === io && adapterPromise) return adapterPromise;

  adapterFor = io;
  const publisher = createClient({ url: env.redisUrl });
  const subscriber = publisher.duplicate();
  publisher.on('error', () => console.error('[realtime] Redis publisher connection error'));
  subscriber.on('error', () => console.error('[realtime] Redis subscriber connection error'));

  adapterPromise = Promise.all([publisher.connect(), subscriber.connect()])
    .then(() => {
      io.adapter(createAdapter(publisher, subscriber));
      adapterAttached = true;
      console.log('[realtime] Redis adapter enabled for cross-instance rooms');
    })
    .catch((error: unknown) => {
      adapterFor = null;
      adapterPromise = null;
      adapterAttached = false;
      const reason = error instanceof Error ? error.name : 'unknown error';
      console.error(`[realtime] Redis adapter initialization failed (${reason})`);
      throw new Error('Unable to initialize the Socket.IO Redis adapter');
    });

  // Attach a rejection handler immediately; the request/socket middleware also
  // awaits this same promise and returns a safe error to the client if needed.
  void adapterPromise.catch(() => undefined);
  return adapterPromise;
}

export function setIO(io: Server): void {
  ioRef = io;
  if (env.redisUrl) {
    void configureRedisAdapter(io).catch(() => undefined);
  } else {
    void configureRedisAdapter(io);
  }
}

/** Wait for the shared adapter before serving requests that emit room events. */
export function waitForRealtimeReady(): Promise<void> {
  if (!env.redisUrl || !ioRef) return Promise.resolve();
  return configureRedisAdapter(ioRef);
}

export function getIO(): Server | null {
  return ioRef;
}

/** Emit an event to everyone in a project room. */
export function emitToProject(projectId: string, event: string, payload: unknown): void {
  ioRef?.to(`project:${projectId}`).emit(event, payload);
}

/** Emit an event to one user's personal room (all their open tabs). */
export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioRef?.to(`user:${userId}`).emit(event, payload);
}

/** Revoke an active project room when a member is removed from that project. */
export function removeUserFromProjectRoom(userId: string, projectId: string): void {
  ioRef?.in(`user:${userId}`).socketsLeave(`project:${projectId}`);
}

/** Disconnect all tabs immediately when an account is removed from a workspace. */
export function disconnectUserSockets(userId: string): void {
  ioRef?.in(`user:${userId}`).disconnectSockets(true);
}
