import { randomUUID } from 'node:crypto';
import type { SessionRevokeReason } from '../../../../generated/prisma/client.ts';
import type {
  AdminRecord,
  AuthRepositoryInterface,
  CreateSessionData,
  RotateRefreshTokenData,
} from '../interfaces/auth-repository.interface.ts';

type SessionRow = {
  id: string;
  adminId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevokeReason | null;
};

type TokenRow = {
  id: string;
  sessionId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
};

export class AuthRepositoryInMemory implements AuthRepositoryInterface {
  admins: AdminRecord[] = [];
  sessions: SessionRow[] = [];
  tokens: TokenRow[] = [];

  async findAdminByEmail(email: string) {
    return this.admins.find(admin => admin.email === email) ?? null;
  }

  async findAdminById(id: string) {
    const admin = this.admins.find(item => item.id === id);
    return admin ? { id: admin.id, name: admin.name, email: admin.email } : null;
  }

  async createAdmin(data: { name: string; email: string; passwordHash: string }) {
    const admin = { id: randomUUID(), ...data };
    this.admins.push(admin);
    return { id: admin.id, name: admin.name, email: admin.email };
  }

  async updateAdmin(id: string, data: { name: string; passwordHash: string }) {
    const admin = this.admins.find(item => item.id === id)!;
    Object.assign(admin, data);
    return { id: admin.id, name: admin.name, email: admin.email };
  }

  async createSession(data: CreateSessionData) {
    const session = { id: randomUUID(), adminId: data.adminId, expiresAt: data.expiresAt, revokedAt: null, revokedReason: null };
    this.sessions.push(session);
    this.tokens.push({
      id: randomUUID(),
      sessionId: session.id,
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
      usedAt: null,
      revokedAt: null,
    });
    return { id: session.id };
  }

  async findActiveSession(sessionId: string, now: Date) {
    const session = this.sessions.find(item => item.id === sessionId && !item.revokedAt && item.expiresAt > now);
    return session ? { id: session.id, adminId: session.adminId } : null;
  }

  async findRefreshTokenByHash(tokenHash: string) {
    const token = this.tokens.find(item => item.tokenHash === tokenHash);
    if (!token) return null;
    const session = this.sessions.find(item => item.id === token.sessionId)!;
    return { ...token, session: { id: session.id, adminId: session.adminId, expiresAt: session.expiresAt, revokedAt: session.revokedAt } };
  }

  async rotateRefreshToken({ currentTokenId, sessionId, newTokenHash, expiresAt, now }: RotateRefreshTokenData) {
    const token = this.tokens.find(item => item.id === currentTokenId);
    if (!token || token.usedAt || token.revokedAt || token.expiresAt <= now) return false;
    token.usedAt = now;
    this.tokens.push({ id: randomUUID(), sessionId, tokenHash: newTokenHash, expiresAt, usedAt: null, revokedAt: null });
    this.sessions.find(item => item.id === sessionId)!.expiresAt = expiresAt;
    return true;
  }

  async revokeSession(sessionId: string, reason: SessionRevokeReason, now: Date) {
    const session = this.sessions.find(item => item.id === sessionId);
    if (session && !session.revokedAt) {
      session.revokedAt = now;
      session.revokedReason = reason;
    }
    this.tokens.filter(token => token.sessionId === sessionId && !token.revokedAt).forEach(token => (token.revokedAt = now));
  }
}
