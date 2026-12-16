import { createServer } from 'http';
import { createApp } from './app';
import { initSockets } from './sockets';

/**
 * Vercel Services entrypoint for the Express API + Socket.IO server.
 * Do not call listen(): Vercel owns the HTTP lifecycle and upgrades WebSockets.
 */
const app = createApp();
const server = createServer(app);
initSockets(server);

export default server;
