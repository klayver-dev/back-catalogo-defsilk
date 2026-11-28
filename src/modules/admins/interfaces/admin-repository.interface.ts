export type AdminDTO = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export interface AdminRepositoryInterface {
  findAll(): Promise<AdminDTO[]>;
  emailExists(email: string): Promise<boolean>;
  create(data: { name: string; email: string; passwordHash: string }): Promise<AdminDTO>;
}
