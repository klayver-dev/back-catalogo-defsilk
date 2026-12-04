import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AdminDTO, AdminRepositoryInterface } from '../interfaces/admin-repository.interface.ts';
import { AdminService } from '../services/admin.service.ts';

type Row = AdminDTO & { passwordHash: string };

class AdminRepositoryInMemory implements AdminRepositoryInterface {
  rows: Row[] = [];
  /** Sessões abertas por administrador (para conferir a revogação na troca de senha). */
  sessions: { id: string; adminId: string }[] = [];

  private toDTO({ passwordHash: _hash, ...admin }: Row) {
    return admin;
  }

  async findAll() {
    return this.rows.map(row => this.toDTO(row));
  }

  async emailExists(email: string) {
    return this.rows.some(admin => admin.email === email);
  }

  async create(data: { name: string; email: string; passwordHash: string }) {
    const row = { id: randomUUID(), createdAt: new Date().toISOString(), ...data };
    this.rows.push(row);
    return this.toDTO(row);
  }

  async findById(id: string) {
    const row = this.rows.find(admin => admin.id === id);
    return row ? this.toDTO(row) : null;
  }

  async findIdByEmail(email: string) {
    return this.rows.find(admin => admin.email === email)?.id ?? null;
  }

  async update(id: string, data: { name: string; email: string; passwordHash?: string }) {
    const row = this.rows.find(admin => admin.id === id)!;
    Object.assign(row, data);
    return this.toDTO(row);
  }

  async delete(id: string) {
    this.rows = this.rows.filter(admin => admin.id !== id);
    this.sessions = this.sessions.filter(session => session.adminId !== id);
  }

  async count() {
    return this.rows.length;
  }

  async revokeSessions(adminId: string, exceptSessionId?: string) {
    this.sessions = this.sessions.filter(s => s.adminId !== adminId || s.id === exceptSessionId);
  }
}

describe('AdminService', () => {
  let repository: AdminRepositoryInMemory;
  let service: AdminService;

  beforeEach(() => {
    repository = new AdminRepositoryInMemory();
    service = new AdminService(repository);
  });

  it('cria administrador com senha em hash e sem expor o hash', async () => {
    const admin = await service.create({ name: ' Maria ', email: 'Maria@Loja.com ', password: 'senha-forte-123' });

    expect(admin).toMatchObject({ name: 'Maria', email: 'maria@loja.com' });
    expect(admin).not.toHaveProperty('passwordHash');
    expect(repository.rows[0].passwordHash).not.toBe('senha-forte-123');
    expect(await bcrypt.compare('senha-forte-123', repository.rows[0].passwordHash)).toBe(true);
  });

  it('não permite e-mail repetido', async () => {
    await service.create({ name: 'A', email: 'a@loja.com', password: 'senha-forte-123' });
    await expect(
      service.create({ name: 'B', email: 'A@LOJA.COM', password: 'outra-senha-123' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('valida nome, e-mail e senha mínima de 6 caracteres', async () => {
    await expect(service.create({ name: '', email: 'x@y.com', password: 'senha-forte-123' })).rejects.toThrow();
    await expect(service.create({ name: 'X', email: 'invalido', password: 'senha-forte-123' })).rejects.toThrow();
    await expect(service.create({ name: 'X', email: 'x@y.com', password: '12345' })).rejects.toThrow(
      'A senha deve ter pelo menos 6 caracteres.',
    );
    await expect(service.create({ name: 'X', email: 'x@y.com', password: '123456' })).resolves.toMatchObject({
      email: 'x@y.com',
    });
  });

  describe('update', () => {
    it('altera nome e e-mail mantendo a senha quando ela vem vazia', async () => {
      const admin = await service.create({ name: 'Ana', email: 'ana@loja.com', password: 'senha1' });
      const oldHash = repository.rows[0].passwordHash;

      const updated = await service.update(admin.id, { name: 'Ana Paula', email: 'ANA.P@loja.com', password: '' });

      expect(updated).toMatchObject({ name: 'Ana Paula', email: 'ana.p@loja.com' });
      expect(repository.rows[0].passwordHash).toBe(oldHash);
    });

    it('troca a senha e encerra as outras sessões, mantendo a de quem editou a própria conta', async () => {
      const admin = await service.create({ name: 'Ana', email: 'ana@loja.com', password: 'senha1' });
      repository.sessions = [
        { id: 'atual', adminId: admin.id },
        { id: 'celular', adminId: admin.id },
      ];

      await service.update(admin.id, { name: 'Ana', email: 'ana@loja.com', password: 'nova-senha' }, {
        adminId: admin.id,
        sessionId: 'atual',
      });

      expect(await bcrypt.compare('nova-senha', repository.rows[0].passwordHash)).toBe(true);
      expect(repository.sessions.map(s => s.id)).toEqual(['atual']);
    });

    it('não deixa usar o e-mail de outro administrador', async () => {
      await service.create({ name: 'A', email: 'a@loja.com', password: 'senha1' });
      const b = await service.create({ name: 'B', email: 'b@loja.com', password: 'senha1' });

      await expect(service.update(b.id, { name: 'B', email: 'a@loja.com' })).rejects.toMatchObject({ statusCode: 409 });
    });

    it('responde 404 para administrador inexistente e valida o id', async () => {
      await expect(service.update(randomUUID(), { name: 'X', email: 'x@y.com' })).rejects.toMatchObject({
        statusCode: 404,
      });
      await expect(service.update('nao-e-uuid', { name: 'X', email: 'x@y.com' })).rejects.toThrow();
    });
  });

  describe('delete', () => {
    it('exclui outro administrador', async () => {
      const me = await service.create({ name: 'Eu', email: 'eu@loja.com', password: 'senha1' });
      const other = await service.create({ name: 'Outro', email: 'outro@loja.com', password: 'senha1' });

      await service.delete(other.id, { adminId: me.id, sessionId: 's1' });

      expect(repository.rows.map(r => r.email)).toEqual(['eu@loja.com']);
    });

    it('não permite excluir a própria conta', async () => {
      const me = await service.create({ name: 'Eu', email: 'eu@loja.com', password: 'senha1' });
      await service.create({ name: 'Outro', email: 'outro@loja.com', password: 'senha1' });

      await expect(service.delete(me.id, { adminId: me.id, sessionId: 's1' })).rejects.toMatchObject({
        statusCode: 409,
        code: 'CANNOT_DELETE_SELF',
      });
    });

    it('não permite ficar sem nenhum administrador', async () => {
      const only = await service.create({ name: 'Único', email: 'unico@loja.com', password: 'senha1' });

      await expect(service.delete(only.id)).rejects.toMatchObject({ statusCode: 409, code: 'LAST_ADMIN' });
    });
  });
});
