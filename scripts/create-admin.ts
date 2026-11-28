/**
 * Cria o administrador do painel (ou redefine nome/senha se o e-mail já existir).
 * Uso: defina ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD no ambiente e rode `npm run admin:create`.
 * Não existe cadastro público de administradores.
 */
import { prisma } from '../src/config/prisma.ts';
import { AuthService } from '../src/modules/auth/services/auth.service.ts';

const service = new AuthService();

try {
  const { admin, created } = await service.upsertAdmin({
    name: process.env.ADMIN_NAME ?? 'Administrador',
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });

  console.log(created ? `Administrador criado: ${admin.email}` : `Senha redefinida para: ${admin.email}`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Não foi possível criar o administrador. Verifique ADMIN_EMAIL e ADMIN_PASSWORD (mín. 10 caracteres).');
  console.error(message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
