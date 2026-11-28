import bcrypt from 'bcryptjs';
import { AppError } from '../../../utils/app-error.ts';
import {
  generateRefreshToken,
  hashToken,
  refreshTokenExpiration,
  signAccessToken,
  verifyAccessToken,
} from '../../../utils/token.ts';
import type { AuthRepositoryInterface, PublicAdmin } from '../interfaces/auth-repository.interface.ts';
import { AuthRepository } from '../repositories/auth.repository.ts';
import { adminSetupSchema, loginSchema } from '../schemas/auth.schema.ts';

export const BCRYPT_ROUNDS = 12;
// Hash usado para equalizar o tempo de resposta quando o e-mail não existe (gerado uma única vez).
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash('senha-inexistente', BCRYPT_ROUNDS));

export type SessionMeta = {
  userAgent?: string;
  ipAddress?: string;
};

export type AuthSession = {
  admin: PublicAdmin;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
};

export const SESSION_EXPIRED = 'SESSION_EXPIRED';
export const REFRESH_TOKEN_REUSED = 'REFRESH_TOKEN_REUSED';

export class AuthService {
  constructor(private authRepository: AuthRepositoryInterface = new AuthRepository()) {}

  async login(input: unknown, meta: SessionMeta = {}): Promise<AuthSession> {
    const data = loginSchema.parse(input);
    const admin = await this.authRepository.findAdminByEmail(data.email);

    const passwordMatches = await bcrypt.compare(data.password, admin?.passwordHash ?? (await getDummyHash()));

    if (!admin || !passwordMatches) {
      throw new AppError('E-mail ou senha inválidos.', 401, 'INVALID_CREDENTIALS');
    }

    const refreshToken = generateRefreshToken();
    const refreshTokenExpiresAt = refreshTokenExpiration();

    const session = await this.authRepository.createSession({
      adminId: admin.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshTokenExpiresAt,
      userAgent: meta.userAgent?.slice(0, 255),
      ipAddress: meta.ipAddress,
    });

    const access = signAccessToken({ adminId: admin.id, sessionId: session.id });

    return {
      admin: { id: admin.id, name: admin.name, email: admin.email },
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthSession> {
    if (!rawRefreshToken) {
      throw new AppError('Sessão expirada. Faça login novamente.', 401, SESSION_EXPIRED);
    }

    const stored = await this.authRepository.findRefreshTokenByHash(hashToken(rawRefreshToken));

    if (!stored) {
      throw new AppError('Sessão expirada. Faça login novamente.', 401, SESSION_EXPIRED);
    }

    const now = new Date();
    const { session } = stored;

    // Token já rotacionado/revogado sendo reapresentado: possível roubo. Revoga a sessão inteira.
    if (stored.usedAt || stored.revokedAt) {
      if (!session.revokedAt) {
        await this.authRepository.revokeSession(session.id, 'REUSE_DETECTED', now);
      }
      throw new AppError('Sessão encerrada por segurança. Faça login novamente.', 401, REFRESH_TOKEN_REUSED);
    }

    if (session.revokedAt) {
      throw new AppError('Sessão expirada. Faça login novamente.', 401, SESSION_EXPIRED);
    }

    if (stored.expiresAt <= now || session.expiresAt <= now) {
      await this.authRepository.revokeSession(session.id, 'EXPIRED', now);
      throw new AppError('Sessão expirada. Faça login novamente.', 401, SESSION_EXPIRED);
    }

    const admin = await this.authRepository.findAdminById(session.adminId);

    if (!admin) {
      await this.authRepository.revokeSession(session.id, 'EXPIRED', now);
      throw new AppError('Sessão expirada. Faça login novamente.', 401, SESSION_EXPIRED);
    }

    const refreshToken = generateRefreshToken();
    const refreshTokenExpiresAt = refreshTokenExpiration(now);

    const rotated = await this.authRepository.rotateRefreshToken({
      currentTokenId: stored.id,
      sessionId: session.id,
      newTokenHash: hashToken(refreshToken),
      expiresAt: refreshTokenExpiresAt,
      now,
    });

    // Outro pedido consumiu o mesmo token ao mesmo tempo: trata como reutilização.
    if (!rotated) {
      await this.authRepository.revokeSession(session.id, 'REUSE_DETECTED', now);
      throw new AppError('Sessão encerrada por segurança. Faça login novamente.', 401, REFRESH_TOKEN_REUSED);
    }

    const access = signAccessToken({ adminId: admin.id, sessionId: session.id });

    return {
      admin,
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  /** Logout idempotente: revoga a sessão ligada ao refresh token, se existir. */
  async logout(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) return;

    const stored = await this.authRepository.findRefreshTokenByHash(hashToken(rawRefreshToken));

    if (stored && !stored.session.revokedAt) {
      await this.authRepository.revokeSession(stored.session.id, 'LOGOUT', new Date());
    }
  }

  /** Valida o access token e confirma que a sessão continua ativa (logout/revogação têm efeito imediato). */
  async authenticate(accessToken: string) {
    const payload = verifyAccessToken(accessToken);

    if (!payload) {
      throw new AppError('Token inválido ou expirado.', 401, 'TOKEN_EXPIRED');
    }

    const session = await this.authRepository.findActiveSession(payload.sessionId, new Date());

    if (!session || session.adminId !== payload.adminId) {
      throw new AppError('Sessão encerrada.', 401, SESSION_EXPIRED);
    }

    return payload;
  }

  async me(adminId: string) {
    const admin = await this.authRepository.findAdminById(adminId);
    if (!admin) throw new AppError('Administrador não encontrado.', 404);
    return admin;
  }

  /** Cria o administrador ou redefine nome/senha se o e-mail já existir (usado pelo script admin:create). */
  async upsertAdmin(input: unknown) {
    const data = adminSetupSchema.parse(input);
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    const existing = await this.authRepository.findAdminByEmail(data.email);

    if (existing) {
      const admin = await this.authRepository.updateAdmin(existing.id, { name: data.name, passwordHash });
      return { admin, created: false };
    }

    const admin = await this.authRepository.createAdmin({ name: data.name, email: data.email, passwordHash });
    return { admin, created: true };
  }
}
