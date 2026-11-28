import type { ProductDTO, ProductMediaSnapshot, ProductWriteData } from './product.interface.ts';

export interface ProductRepositoryInterface {
  findMany(options: { activeOnly: boolean }): Promise<ProductDTO[]>;
  findById(id: string, options: { activeOnly: boolean }): Promise<ProductDTO | null>;
  findMediaSnapshot(id: string): Promise<ProductMediaSnapshot | null>;
  categoryExists(categoryId: string): Promise<boolean>;
  create(data: ProductWriteData): Promise<ProductDTO>;
  update(id: string, data: ProductWriteData): Promise<ProductDTO>;
  setActive(id: string, active: boolean): Promise<ProductDTO | null>;
  delete(id: string): Promise<boolean>;
  /** Todos os arquivos do Blob ainda usados por algum produto (fotos e vídeos). */
  findAllMediaPathnames(): Promise<string[]>;
}
