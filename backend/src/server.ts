import http from 'http';
import { createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { initSockets } from './sockets/index';

async function main(): Promise<void> {
  await connectDB();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSockets(httpServer);

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`[server] FlowForge API on http://localhost:${env.port}`);
    console.log(`[server] Swagger docs at http://localhost:${env.port}/api/docs`);
  });
}

main().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
