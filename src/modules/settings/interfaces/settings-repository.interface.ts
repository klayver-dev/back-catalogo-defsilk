export type SettingsDTO = {
  storeName: string;
  whatsapp: string;
  instagram: string;
  heroTitle: string;
  heroHighlight: string;
};

export interface SettingsRepositoryInterface {
  find(): Promise<SettingsDTO | null>;
  upsert(data: SettingsDTO): Promise<SettingsDTO>;
}
