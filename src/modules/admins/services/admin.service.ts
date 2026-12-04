import bcrypt from 'bcryptjs';
import { AppError } from '../../../utils/app-error.ts';
import { adminIdSchema, adminSetupSchema, adminUpdateSchema } from '../../auth/schemas/auth.schema.ts';
import { BCRYPT_ROUNDS } from '../../auth/services/auth.service.ts';
import type { AdminRepositoryInterface } from '../interfaces/admin-repository.interface.ts';
import { AdminRepository } from '../repositories/admin.repository.ts';

/** Quem está fazendo a ação (vem do access token). */
export type Actor = { adminId: string; sessionId: string };

/** Gerenciamento de administradores pelo painel (apenas administradores autenticados). */
export class AdminService {
  constructor(private adminRepository: AdminRepositoryInterface = new AdminRepository()) {}

  async list() {
    return this.adminRepository.findAll();
  }

  async create(input: unknown) {
    const data = adminSetupSchema.parse(input);

    if (await this.adminRepository.emailExists(data.email)) {
      throw new AppError('Já existe um administrador com esse e-mail.', 409, 'CONFLICT');
    }

    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    return this.adminRepository.create({ name: data.name, email: data.email, passwordHash });
  }

  /** Atualiza nome, e-mail e, se informada, a senha (encerrando as outras sessões dessa conta). */
  async update(id: unknown, input: unknown, actor?: Actor) {
    const adminId = adminIdSchema.parse(id);
    const data = adminUpdateSchema.parse(input);
    await this.findOrFail(adminId);

    const owner = await this.adminRepository.findIdByEmail(data.email);
    if (owner && owner !== adminId) {
      throw new AppError('Já existe um administrador com esse e-mail.', 409, 'CONFLICT');
    }

    const passwordHash = data.password ? await bcrypt.hash(data.password, BCRYPT_ROUNDS) : undefined;
    const admin = await this.adminRepository.update(adminId, {
      name: data.name,
      email: data.email,
      ...(passwordHash ? { passwordHash } : {}),
    });

    // Senha nova derruba as sessões abertas; quem trocou a própria senha continua logado nesta.
    if (passwordHash) {
      await this.adminRepository.revokeSessions(adminId, actor?.adminId === adminId ? actor.sessionId : undefined);
    }

    return admin;
  }

  async delete(id: unknown, actor?: Actor) {
    const adminId = adminIdSchema.parse(id);
    await this.findOrFail(adminId);

    if (actor?.adminId === adminId) {
      throw new AppError('Você não pode excluir a própria conta.', 409, 'CANNOT_DELETE_SELF');
    }
    if ((await this.adminRepository.count()) <= 1) {
      throw new AppError('O painel precisa de pelo menos um administrador.', 409, 'LAST_ADMIN');
    }

    await this.adminRepository.delete(adminId);
  }

  private async findOrFail(id: string) {
    const admin = await this.adminRepository.findById(id);
    if (!admin) throw new AppError('Administrador não encontrado.', 404, 'NOT_FOUND');
    return admin;
  }
}
