import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext<Socket | null>(null);

/**
 * One shared Socket.IO connection per logged-in session.
 * The JWT is sent in the handshake `auth.token`; the server verifies it
 * and rejects unauthenticated clients.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const socketRef = useRef<Socket | null>(null);

  const socket = useMemo(() => {
    if (!token) return null;
    const url = import.meta.env.VITE_SOCKET_URL || undefined; // undefined -> same origin (Vite proxy in dev and Vercel Services)
    const s = io(url, {
      path: '/socket.io',
      auth: { token },
      // Vercel WebSockets are instance-pinned; polling fallback is not sticky across functions.
      transports: ['websocket'],
    });
    socketRef.current = s;
    return s;
  }, [token]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [socket]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useSocket(): Socket | null {
  return useContext(SocketContext);
}

/**
 * Reactive connection state. `socket.connected` is a plain property, so reading it
 * during render does NOT re-render when it flips — this hook subscribes to the
 * connect/disconnect events and returns React state instead.
 */
export function useSocketConnected(): boolean {
  const socket = useSocket();
  const [connected, setConnected] = useState(() => socket?.connected ?? false);

  useEffect(() => {
    if (!socket) {
      setConnected(false);
      return;
    }
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    setConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  return connected;
}

/** Join a project's live room while the component is mounted (and re-join after reconnects). */
export function useProjectRoom(projectId: string | undefined): void {
  const socket = useSocket();
  useEffect(() => {
    if (!socket || !projectId) return;
    const join = () => socket.emit('project:join', projectId);
    join(); // if not connected yet, socket.io buffers this until the connection opens
    socket.on('connect', join); // server-side rooms are lost on reconnect -> re-join
    return () => {
      socket.off('connect', join);
      socket.emit('project:leave', projectId);
    };
  }, [socket, projectId]);
}
