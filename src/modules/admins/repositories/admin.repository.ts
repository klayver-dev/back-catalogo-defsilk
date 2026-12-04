import { prisma } from '../../../config/prisma.ts';
import type { AdminRepositoryInterface } from '../interfaces/admin-repository.interface.ts';

// Nunca seleciona o hash da senha.
const select = { id: true, name: true, email: true, createdAt: true } as const;

const toDTO = (admin: { id: string; name: string; email: string; createdAt: Date }) => ({
  ...admin,
  createdAt: admin.createdAt.toISOString(),
});

export class AdminRepository implements AdminRepositoryInterface {
  async findAll() {
    const admins = await prisma.admin.findMany({ select, orderBy: { createdAt: 'asc' } });
    return admins.map(toDTO);
  }

  async emailExists(email: string) {
    return (await prisma.admin.count({ where: { email } })) > 0;
  }

  async create(data: { name: string; email: string; passwordHash: string }) {
    return toDTO(await prisma.admin.create({ data, select }));
  }

  async findById(id: string) {
    const admin = await prisma.admin.findUnique({ where: { id }, select });
    return admin ? toDTO(admin) : null;
  }

  async findIdByEmail(email: string) {
    const admin = await prisma.admin.findUnique({ where: { email }, select: { id: true } });
    return admin?.id ?? null;
  }

  async update(id: string, data: { name: string; email: string; passwordHash?: string }) {
    return toDTO(await prisma.admin.update({ where: { id }, data, select }));
  }

  async delete(id: string) {
    // Sessões e refresh tokens saem junto (onDelete: Cascade): o acesso acaba na hora.
    await prisma.admin.delete({ where: { id } });
  }

  async count() {
    return prisma.admin.count();
  }

  async revokeSessions(adminId: string, exceptSessionId?: string) {
    await prisma.session.deleteMany({
      where: { adminId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
  }
}
