import bcrypt from 'bcryptjs';
import { AppError } from '../../../utils/app-error.ts';
import { adminSetupSchema } from '../../auth/schemas/auth.schema.ts';
import { BCRYPT_ROUNDS } from '../../auth/services/auth.service.ts';
import type { AdminRepositoryInterface } from '../interfaces/admin-repository.interface.ts';
import { AdminRepository } from '../repositories/admin.repository.ts';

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
}
