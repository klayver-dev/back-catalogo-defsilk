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
  /** Todos os arquivos do Blob ainda em uso: fotos e vídeos de produtos e fotos guardadas em orçamentos. */
  findAllMediaPathnames(): Promise<string[]>;
  /** Dos arquivos informados, os que algum orçamento ainda usa (não podem ser apagados). */
  findQuotedPathnames(pathnames: string[]): Promise<string[]>;
}
