/**
 * Seed não destrutivo: cria apenas o que ainda não existe.
 * - Configurações da loja (valores do catálogo original).
 * - Categorias do catálogo original.
 * Produtos não são semeados: as fotos do protótipo eram de referência e não devem ir para o Blob.
 */
import { prisma } from '../src/config/prisma.ts';
import { DEFAULT_SETTINGS } from '../src/modules/settings/schemas/settings.schema.ts';

const CATEGORIES = [
  'Tags para Joias',
  'Trios de Cartelas',
  'Kits Prontos',
  'Sacolas de Papel',
  'Cartões',
  'Adesivos',
  'Tags para Roupas',
];

try {
  await prisma.storeSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...DEFAULT_SETTINGS },
    update: {},
  });

  const existing = await prisma.category.count();

  if (existing === 0) {
    await prisma.category.createMany({
      data: CATEGORIES.map((name, position) => ({ name, position })),
      skipDuplicates: true,
    });
    console.log(`${CATEGORIES.length} categorias criadas.`);
  } else {
    console.log('Categorias já existem; nada foi alterado.');
  }
} finally {
  await prisma.$disconnect();
}
