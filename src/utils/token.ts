import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.ts';

const ISSUER = 'catalogo-api';
const AUDIENCE = 'catalogo-admin';

export type AccessTokenPayload = {
  adminId: string;
  sessionId: string;
};

/** Refresh token opaco (não é JWT): só o hash vai para o banco. */
export function generateRefreshToken() {
  return randomBytes(48).toString('base64url');
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiration(from = new Date()) {
  return new Date(from.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export function signAccessToken({ adminId, sessionId }: AccessTokenPayload) {
  const expiresInSeconds = env.ACCESS_TOKEN_TTL_MINUTES * 60;
  const token = jwt.sign({ sid: sessionId }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: adminId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: expiresInSeconds,
  });

  return { token, expiresAt: new Date(Date.now() + expiresInSeconds * 1000) };
}

/** Retorna o payload ou `null` se o token for inválido/expirado. */
export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || typeof decoded.sid !== 'string') {
      return null;
    }

    return { adminId: decoded.sub, sessionId: decoded.sid };
  } catch {
    return null;
  }
}
