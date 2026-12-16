import { Server, Socket } from 'socket.io';
import type { Server as HttpServer } from 'http';
import { connectDB } from '../config/db';
import { env } from '../config/env';
import { verifyToken } from '../middleware/auth';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { setIO, waitForRealtimeReady } from './realtime';

interface SocketUser {
  id: string;
  workspaceId: string;
  name: string;
  role: string;
}

interface AuthedSocket extends Socket {
  data: { user?: SocketUser };
}

/**
 * Socket.IO setup:
 *  - JWT authentication on handshake (auth.token)
 *  - Each socket joins its own personal room ("user:<id>") for notifications
 *  - Project rooms ("project:<id>") are joined ONLY after a membership check
 *  - No project data is ever broadcast to sockets that are not in the room
 *
 * Vercel routes /socket.io/* to the backend service. The browser uses the
 * WebSocket transport directly because function instances are not sticky.
 */
export function initSockets(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: env.corsOrigins.includes('*') ? true : env.corsOrigins, credentials: true },
  });

  setIO(io);

  // Authenticate on handshake: reject connections without a valid token.
  // Mongoose and Redis are initialized lazily and reused by warm function instances.
  io.use(async (socket, next) => {
    try {
      await Promise.all([connectDB(), waitForRealtimeReady()]);
      const token = (socket.handshake.auth?.token as string | undefined) ?? '';
      if (!token) return next(new Error('UNAUTHORIZED'));
      const payload = verifyToken(token);
      const user = await User.findById(payload.sub).select('name role isVerified workspaceId').lean();
      if (!user || !user.isVerified || !user.workspaceId) return next(new Error('UNAUTHORIZED'));
      (socket as AuthedSocket).data.user = {
        id: String(user._id),
        workspaceId: String(user.workspaceId),
        name: user.name,
        role: user.role,
      };
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: AuthedSocket) => {
    const user = socket.data.user!;
    socket.join(`user:${user.id}`);

    // Client asks to watch a project: verify membership before joining the room.
    socket.on('project:join', async (projectId: string, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        if (typeof projectId !== 'string' || !/^[a-f\d]{24}$/i.test(projectId)) {
          return ack?.({ ok: false, error: 'INVALID_PROJECT_ID' });
        }
        const project = await Project.findOne({ _id: projectId, workspaceId: user.workspaceId }).select('owner members').lean();
        if (!project) return ack?.({ ok: false, error: 'NOT_FOUND' });
        const isMember =
          String(project.owner) === user.id || project.members.some((m) => String(m) === user.id);
        if (user.role !== 'admin' && !isMember) {
          return ack?.({ ok: false, error: 'FORBIDDEN' });
        }
        await socket.join(`project:${projectId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'SERVER_ERROR' });
      }
    });

    socket.on('project:leave', async (projectId: string) => {
      if (typeof projectId === 'string' && /^[a-f\d]{24}$/i.test(projectId)) {
        await socket.leave(`project:${projectId}`);
      }
    });

    socket.on('disconnect', () => {
      // Socket.IO automatically removes the socket from all rooms on disconnect.
    });
  });

  return io;
}
