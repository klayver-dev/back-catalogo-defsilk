export type CategoryDTO = {
  id: string;
  name: string;
  position: number;
};

export type AdminCategoryDTO = CategoryDTO & { productCount: number };

export interface CategoryRepositoryInterface {
  findAll(): Promise<CategoryDTO[]>;
  findAllWithCounts(): Promise<AdminCategoryDTO[]>;
  findById(id: string): Promise<CategoryDTO | null>;
  findByName(name: string): Promise<CategoryDTO | null>;
  create(name: string): Promise<CategoryDTO>;
  rename(id: string, name: string): Promise<CategoryDTO>;
  reorder(orderedIds: string[]): Promise<void>;
  countProducts(id: string): Promise<number>;
  delete(id: string): Promise<void>;
}
