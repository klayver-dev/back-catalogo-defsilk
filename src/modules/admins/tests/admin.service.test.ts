import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AdminDTO, AdminRepositoryInterface } from '../interfaces/admin-repository.interface.ts';
import { AdminService } from '../services/admin.service.ts';

class AdminRepositoryInMemory implements AdminRepositoryInterface {
  rows: (AdminDTO & { passwordHash: string })[] = [];

  async findAll() {
    return this.rows.map(({ passwordHash: _hash, ...admin }) => admin);
  }

  async emailExists(email: string) {
    return this.rows.some(admin => admin.email === email);
  }

  async create(data: { name: string; email: string; passwordHash: string }) {
    const row = { id: randomUUID(), createdAt: new Date().toISOString(), ...data };
    this.rows.push(row);
    const { passwordHash: _hash, ...admin } = row;
    return admin;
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

  it('valida nome, e-mail e tamanho mínimo da senha', async () => {
    await expect(service.create({ name: '', email: 'x@y.com', password: 'senha-forte-123' })).rejects.toThrow();
    await expect(service.create({ name: 'X', email: 'invalido', password: 'senha-forte-123' })).rejects.toThrow();
    await expect(service.create({ name: 'X', email: 'x@y.com', password: 'curta' })).rejects.toThrow(
      'A senha deve ter pelo menos 10 caracteres.',
    );
  });
});
