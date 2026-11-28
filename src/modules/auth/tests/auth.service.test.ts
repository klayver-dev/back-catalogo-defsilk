import { beforeEach, describe, expect, it } from 'vitest';
import { hashToken } from '../../../utils/token.ts';
import { AuthService } from '../services/auth.service.ts';
import { AuthRepositoryInMemory } from './auth-repository-in-memory.ts';

const credentials = { email: 'admin@defsilk.test', password: 'senha-super-forte' };

describe('AuthService', () => {
  let repository: AuthRepositoryInMemory;
  let service: AuthService;

  beforeEach(async () => {
    repository = new AuthRepositoryInMemory();
    service = new AuthService(repository);
    await service.upsertAdmin({ name: 'Admin', ...credentials });
  });

  describe('login', () => {
    it('cria sessão e emite access token + refresh token (guardado só como hash)', async () => {
      const session = await service.login(credentials);

      expect(session.admin.email).toBe(credentials.email);
      expect(session.accessToken).toEqual(expect.any(String));
      expect(session.refreshToken).not.toBe(session.accessToken);
      expect(repository.sessions).toHaveLength(1);
      expect(repository.tokens[0].tokenHash).toBe(hashToken(session.refreshToken));
      expect(repository.tokens[0].tokenHash).not.toBe(session.refreshToken);
      expect(session.refreshTokenExpiresAt.getTime()).toBeGreaterThan(session.accessTokenExpiresAt.getTime());
    });

    it('rejeita senha errada e e-mail inexistente com a mesma mensagem', async () => {
      await expect(service.login({ ...credentials, password: 'errada' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'E-mail ou senha inválidos.',
      });
      await expect(service.login({ email: 'outro@x.com', password: 'x' })).rejects.toMatchObject({
        statusCode: 401,
        message: 'E-mail ou senha inválidos.',
      });
    });

    it('valida o formato dos dados', async () => {
      await expect(service.login({ email: 'invalido', password: '' })).rejects.toThrow();
    });
  });

  describe('refresh', () => {
    it('rotaciona: novo par de tokens e o refresh anterior deixa de valer', async () => {
      const first = await service.login(credentials);
      const second = await service.refresh(first.refreshToken);

      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.accessToken).toEqual(expect.any(String));
      expect(repository.tokens.find(t => t.tokenHash === hashToken(first.refreshToken))?.usedAt).toBeInstanceOf(Date);

      const third = await service.refresh(second.refreshToken);
      expect(third.refreshToken).not.toBe(second.refreshToken);
    });

    it('detecta reutilização de token rotacionado e revoga a sessão inteira', async () => {
      const first = await service.login(credentials);
      const second = await service.refresh(first.refreshToken);

      await expect(service.refresh(first.refreshToken)).rejects.toMatchObject({
        statusCode: 401,
        code: 'REFRESH_TOKEN_REUSED',
      });

      expect(repository.sessions[0].revokedReason).toBe('REUSE_DETECTED');
      // O token legítimo mais recente também perde a validade.
      await expect(service.refresh(second.refreshToken)).rejects.toMatchObject({ statusCode: 401 });
      await expect(service.authenticate(second.accessToken)).rejects.toMatchObject({ statusCode: 401 });
    });

    it('rejeita refresh ausente, desconhecido ou expirado', async () => {
      await expect(service.refresh(undefined)).rejects.toMatchObject({ statusCode: 401, code: 'SESSION_EXPIRED' });
      await expect(service.refresh('nao-existe')).rejects.toMatchObject({ statusCode: 401 });

      const session = await service.login(credentials);
      repository.tokens[0].expiresAt = new Date(Date.now() - 1000);

      await expect(service.refresh(session.refreshToken)).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(repository.sessions[0].revokedReason).toBe('EXPIRED');
    });

    it('somente uma de duas renovações simultâneas com o mesmo token é aceita', async () => {
      const session = await service.login(credentials);
      const results = await Promise.allSettled([
        service.refresh(session.refreshToken),
        service.refresh(session.refreshToken),
      ]);

      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    });
  });

  describe('logout e autenticação', () => {
    it('logout revoga a sessão: refresh e access token deixam de funcionar', async () => {
      const session = await service.login(credentials);
      await expect(service.authenticate(session.accessToken)).resolves.toMatchObject({
        adminId: session.admin.id,
      });

      await service.logout(session.refreshToken);

      expect(repository.sessions[0].revokedReason).toBe('LOGOUT');
      await expect(service.refresh(session.refreshToken)).rejects.toMatchObject({ statusCode: 401 });
      await expect(service.authenticate(session.accessToken)).rejects.toMatchObject({ statusCode: 401 });
    });

    it('logout sem cookie é idempotente', async () => {
      await expect(service.logout(undefined)).resolves.toBeUndefined();
    });

    it('rejeita access token inválido', async () => {
      await expect(service.authenticate('abc.def.ghi')).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  it('upsertAdmin redefine a senha de um e-mail existente', async () => {
    const result = await service.upsertAdmin({ name: 'Novo nome', ...credentials, password: 'outra-senha-forte' });

    expect(result.created).toBe(false);
    await expect(service.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
    await expect(service.login({ ...credentials, password: 'outra-senha-forte' })).resolves.toBeTruthy();
  });
});
