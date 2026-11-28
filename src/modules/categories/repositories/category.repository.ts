import { prisma } from '../../../config/prisma.ts';
import type { CategoryRepositoryInterface } from '../interfaces/category-repository.interface.ts';

const select = { id: true, name: true, position: true } as const;
const orderBy = [{ position: 'asc' as const }, { createdAt: 'asc' as const }];

export class CategoryRepository implements CategoryRepositoryInterface {
  async findAll() {
    return prisma.category.findMany({ select, orderBy });
  }

  async findAllWithCounts() {
    const categories = await prisma.category.findMany({
      select: { ...select, _count: { select: { products: true } } },
      orderBy,
    });
    return categories.map(({ _count, ...category }) => ({ ...category, productCount: _count.products }));
  }

  async findById(id: string) {
    return prisma.category.findUnique({ where: { id }, select });
  }

  async findByName(name: string) {
    return prisma.category.findFirst({ where: { name: { equals: name, mode: 'insensitive' } }, select });
  }

  async create(name: string) {
    // Nova categoria vai para o fim da lista.
    const last = await prisma.category.aggregate({ _max: { position: true } });
    return prisma.category.create({ data: { name, position: (last._max.position ?? -1) + 1 }, select });
  }

  async rename(id: string, name: string) {
    return prisma.category.update({ where: { id }, data: { name }, select });
  }

  async reorder(orderedIds: string[]) {
    await prisma.$transaction(async tx => {
      for (const [position, id] of orderedIds.entries()) {
        await tx.category.update({ where: { id }, data: { position } });
      }
    });
  }

  async countProducts(id: string) {
    return prisma.product.count({ where: { categoryId: id } });
  }

  async delete(id: string) {
    await prisma.category.delete({ where: { id } });
  }
}
