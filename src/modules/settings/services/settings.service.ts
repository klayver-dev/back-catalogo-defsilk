import type { CategoryRepositoryInterface } from '../../categories/interfaces/category-repository.interface.ts';
import { CategoryRepository } from '../../categories/repositories/category.repository.ts';
import type { ProductRepositoryInterface } from '../../products/interfaces/product-repository.interface.ts';
import { ProductRepository } from '../../products/repositories/product.repository.ts';
import type { SettingsRepositoryInterface } from '../interfaces/settings-repository.interface.ts';
import { SettingsRepository } from '../repositories/settings.repository.ts';
import { DEFAULT_SETTINGS, settingsSchema } from '../schemas/settings.schema.ts';

export class SettingsService {
  constructor(
    private settingsRepository: SettingsRepositoryInterface = new SettingsRepository(),
    private categoryRepository: CategoryRepositoryInterface = new CategoryRepository(),
    private productRepository: ProductRepositoryInterface = new ProductRepository(),
  ) {}

  async get() {
    return (await this.settingsRepository.find()) ?? DEFAULT_SETTINGS;
  }

  async update(input: unknown) {
    return this.settingsRepository.upsert(settingsSchema.parse(input));
  }

  /** Exporta todos os dados do catálogo em JSON (botão "Baixar backup" do painel). */
  async exportBackup() {
    const [settings, categories, products] = await Promise.all([
      this.get(),
      this.categoryRepository.findAll(),
      this.productRepository.findMany({ activeOnly: false }),
    ]);

    return { exportedAt: new Date().toISOString(), settings, categories, products };
  }
}
