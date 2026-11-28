import { AppError } from '../../../utils/app-error.ts';
import type { CategoryRepositoryInterface } from '../interfaces/category-repository.interface.ts';
import { CategoryRepository } from '../repositories/category.repository.ts';
import { categoryIdSchema, categoryNameSchema, categoryOrderSchema } from '../schemas/category.schema.ts';

export class CategoryService {
  constructor(private categoryRepository: CategoryRepositoryInterface = new CategoryRepository()) {}

  async list() {
    return this.categoryRepository.findAll();
  }

  async listWithCounts() {
    return this.categoryRepository.findAllWithCounts();
  }

  async create(input: unknown) {
    const { name } = categoryNameSchema.parse(input);
    await this.assertNameAvailable(name);
    return this.categoryRepository.create(name);
  }

  async rename(id: unknown, input: unknown) {
    const categoryId = categoryIdSchema.parse(id);
    const { name } = categoryNameSchema.parse(input);
    await this.findOrFail(categoryId);
    await this.assertNameAvailable(name, categoryId);
    return this.categoryRepository.rename(categoryId, name);
  }

  async reorder(input: unknown) {
    const { ids } = categoryOrderSchema.parse(input);
    const current = await this.categoryRepository.findAll();
    const currentIds = new Set(current.map(category => category.id));

    if (ids.length !== currentIds.size || ids.some(id => !currentIds.has(id))) {
      throw new AppError('A ordenação deve conter todas as categorias.', 400, 'VALIDATION_ERROR');
    }

    await this.categoryRepository.reorder(ids);
    return this.categoryRepository.findAllWithCounts();
  }

  async delete(id: unknown) {
    const categoryId = categoryIdSchema.parse(id);
    await this.findOrFail(categoryId);

    if ((await this.categoryRepository.countProducts(categoryId)) > 0) {
      throw new AppError('Mova ou exclua os produtos desta categoria antes.', 409, 'CATEGORY_IN_USE');
    }

    await this.categoryRepository.delete(categoryId);
  }

  private async findOrFail(id: string) {
    const category = await this.categoryRepository.findById(id);
    if (!category) throw new AppError('Categoria não encontrada.', 404, 'NOT_FOUND');
    return category;
  }

  private async assertNameAvailable(name: string, ignoreId?: string) {
    const existing = await this.categoryRepository.findByName(name);
    if (existing && existing.id !== ignoreId) {
      throw new AppError('Já existe uma categoria com esse nome.', 409, 'CONFLICT');
    }
  }
}
