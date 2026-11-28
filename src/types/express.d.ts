export type AuthContext = {
  adminId: string;
  sessionId: string;
};

declare global {
  namespace Express {
    interface Locals {
      auth?: AuthContext;
    }
  }
}
