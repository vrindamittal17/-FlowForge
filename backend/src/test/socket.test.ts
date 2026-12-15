import http from 'http';
import { io as ioc, Socket } from 'socket.io-client';
import { createApp } from '../app';
import { initSockets } from '../sockets/index';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { Types } from 'mongoose';
import { Project } from '../models/Project';
import { signToken } from '../middleware/auth';
import { emitToProject } from '../sockets/realtime';

let httpServer: http.Server;
let port: number;

beforeAll(async () => {
  const app = createApp();
  httpServer = http.createServer(app);
  initSockets(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  port = (httpServer.address() as { port: number }).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

function connect(token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioc(`http://localhost:${port}`, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    s.on('connect', () => resolve(s));
    s.on('connect_error', (err) => {
      s.close();
      reject(err);
    });
  });
}

describe('Socket.IO authorization', () => {
  it('rejects connections without a token', async () => {
    await expect(connect()).rejects.toThrow(/UNAUTHORIZED/);
  });

  it('rejects connections with an invalid token', async () => {
    await expect(connect('not-a-jwt')).rejects.toThrow(/UNAUTHORIZED/);
  });

  it('lets members join their project room but not others', async () => {
    const ownerId = new Types.ObjectId();
    const workspace = await Workspace.create({ name: 'Owner Company', owner: ownerId });
    const outsiderId = new Types.ObjectId();
    const outsiderWorkspace = await Workspace.create({ name: 'Outsider Company', owner: outsiderId });
    const owner = await User.create({ _id: ownerId, workspaceId: workspace._id, name: 'Owner', email: 'o@x.com', password: 'x', role: 'manager', isVerified: true });
    const outsider = await User.create({ _id: outsiderId, workspaceId: outsiderWorkspace._id, name: 'Outsider', email: 'out@x.com', password: 'x', role: 'member', isVerified: true });
    const project = await Project.create({ name: 'Room', workspaceId: workspace._id, owner: owner._id, members: [owner._id] });

    const ownerSock = await connect(signToken(owner));
    const outsiderSock = await connect(signToken(outsider));

    const joinOwner = await new Promise<{ ok: boolean }>((resolve) => ownerSock.emit('project:join', String(project._id), resolve));
    expect(joinOwner.ok).toBe(true);

    const joinOutsider = await new Promise<{ ok: boolean }>((resolve) => outsiderSock.emit('project:join', String(project._id), resolve));
    expect(joinOutsider.ok).toBe(false);

    // Emission to the project room must reach the owner but NOT the outsider.
    const outsiderReceived = new Promise<boolean>((resolve) => {
      outsiderSock.on('task:created', () => resolve(true));
      setTimeout(() => resolve(false), 500);
    });
    const ownerReceived = new Promise<boolean>((resolve) => {
      ownerSock.on('task:created', () => resolve(true));
      setTimeout(() => resolve(false), 500);
    });

    emitToProject(String(project._id), 'task:created', { hello: 'world' });

    expect(await ownerReceived).toBe(true);
    expect(await outsiderReceived).toBe(false);

    ownerSock.close();
    outsiderSock.close();
  });
});
