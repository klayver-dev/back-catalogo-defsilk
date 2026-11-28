import type { SessionRevokeReason } from '../../../../generated/prisma/client.ts';

export type AdminRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
};

export type PublicAdmin = {
  id: string;
  name: string;
  email: string;
};

export type RefreshTokenWithSession = {
  id: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  session: {
    id: string;
    adminId: string;
    expiresAt: Date;
    revokedAt: Date | null;
  };
};

export type CreateSessionData = {
  adminId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent?: string;
  ipAddress?: string;
};

export type RotateRefreshTokenData = {
  currentTokenId: string;
  sessionId: string;
  newTokenHash: string;
  expiresAt: Date;
  now: Date;
};

export interface AuthRepositoryInterface {
  findAdminByEmail(email: string): Promise<AdminRecord | null>;
  findAdminById(id: string): Promise<PublicAdmin | null>;
  createAdmin(data: { name: string; email: string; passwordHash: string }): Promise<PublicAdmin>;
  updateAdmin(id: string, data: { name: string; passwordHash: string }): Promise<PublicAdmin>;

  createSession(data: CreateSessionData): Promise<{ id: string }>;
  findActiveSession(sessionId: string, now: Date): Promise<{ id: string; adminId: string } | null>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenWithSession | null>;
  /** Marca o token atual como usado e cria o próximo de forma atômica. Retorna false se o token já tiver sido usado. */
  rotateRefreshToken(data: RotateRefreshTokenData): Promise<boolean>;
  /** Revoga a sessão e todos os seus refresh tokens. */
  revokeSession(sessionId: string, reason: SessionRevokeReason, now: Date): Promise<void>;
}
