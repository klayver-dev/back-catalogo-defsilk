import type { SessionRevokeReason } from '../../../../generated/prisma/client.ts';
import { prisma } from '../../../config/prisma.ts';
import type {
  AuthRepositoryInterface,
  CreateSessionData,
  RotateRefreshTokenData,
} from '../interfaces/auth-repository.interface.ts';

const publicAdminSelect = { id: true, name: true, email: true } as const;

export class AuthRepository implements AuthRepositoryInterface {
  async findAdminByEmail(email: string) {
    return prisma.admin.findUnique({
      where: { email },
      select: { ...publicAdminSelect, passwordHash: true },
    });
  }

  async findAdminById(id: string) {
    return prisma.admin.findUnique({ where: { id }, select: publicAdminSelect });
  }

  async createAdmin(data: { name: string; email: string; passwordHash: string }) {
    return prisma.admin.create({ data, select: publicAdminSelect });
  }

  async updateAdmin(id: string, data: { name: string; passwordHash: string }) {
    return prisma.admin.update({ where: { id }, data, select: publicAdminSelect });
  }

  async createSession({ adminId, tokenHash, expiresAt, userAgent, ipAddress }: CreateSessionData) {
    return prisma.session.create({
      data: {
        adminId,
        expiresAt,
        userAgent,
        ipAddress,
        refreshTokens: { create: { tokenHash, expiresAt } },
      },
      select: { id: true },
    });
  }

  async findActiveSession(sessionId: string, now: Date) {
    return prisma.session.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, adminId: true },
    });
  }

  async findRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        tokenHash: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        session: { select: { id: true, adminId: true, expiresAt: true, revokedAt: true } },
      },
    });
  }

  async rotateRefreshToken({ currentTokenId, sessionId, newTokenHash, expiresAt, now }: RotateRefreshTokenData) {
    return prisma.$transaction(async tx => {
      // Condição atômica: só um pedido concorrente consegue consumir o token.
      const consumed = await tx.refreshToken.updateMany({
        where: { id: currentTokenId, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) return false;

      await tx.refreshToken.create({ data: { sessionId, tokenHash: newTokenHash, expiresAt } });
      await tx.session.update({ where: { id: sessionId }, data: { lastUsedAt: now, expiresAt } });

      return true;
    });
  }

  async revokeSession(sessionId: string, reason: SessionRevokeReason, now: Date) {
    await prisma.$transaction(async tx => {
      await tx.session.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: now, revokedReason: reason },
      });
      await tx.refreshToken.updateMany({
        where: { sessionId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}
