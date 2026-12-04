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
  findById(id: string): Promise<AdminDTO | null>;
  /** Id do administrador dono do e-mail (para checar duplicidade na edição). */
  findIdByEmail(email: string): Promise<string | null>;
  update(id: string, data: { name: string; email: string; passwordHash?: string }): Promise<AdminDTO>;
  delete(id: string): Promise<void>;
  count(): Promise<number>;
  /** Encerra as sessões do administrador, exceto a informada (troca de senha). */
  revokeSessions(adminId: string, exceptSessionId?: string): Promise<void>;
}
