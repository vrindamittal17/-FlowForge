export interface AuthUser {
  id: string;
  workspaceId: string;
  workspaceName: string;
  role: 'admin' | 'manager' | 'member';
  email: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
export {};
