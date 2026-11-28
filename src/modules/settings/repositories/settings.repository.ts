import { prisma } from '../../../config/prisma.ts';
import type { SettingsDTO, SettingsRepositoryInterface } from '../interfaces/settings-repository.interface.ts';

const SETTINGS_ID = 1;
const select = { storeName: true, whatsapp: true, instagram: true, heroTitle: true, heroHighlight: true } as const;

export class SettingsRepository implements SettingsRepositoryInterface {
  async find() {
    return prisma.storeSettings.findUnique({ where: { id: SETTINGS_ID }, select });
  }

  async upsert(data: SettingsDTO) {
    return prisma.storeSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...data },
      update: data,
      select,
    });
  }
}
