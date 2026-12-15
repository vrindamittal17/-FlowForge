import type { Server } from 'socket.io';

let ioRef: Server | null = null;

export function setIO(io: Server): void {
  ioRef = io;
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
