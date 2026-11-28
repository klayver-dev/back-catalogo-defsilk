import type { NextFunction, Request, Response } from 'express';
import { SettingsService } from '../services/settings.service.ts';

export class SettingsController {
  constructor(private settingsService: SettingsService = new SettingsService()) {}

  async get(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.settingsService.get());
    } catch (error) {
      return next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.settingsService.update(req.body));
    } catch (error) {
      return next(error);
    }
  }

  async backup(_req: Request, res: Response, next: NextFunction) {
    try {
      const backup = await this.settingsService.exportBackup();
      const date = backup.exportedAt.slice(0, 10);
      res.setHeader('Content-Disposition', `attachment; filename="defsilk-backup-${date}.json"`);
      return res.status(200).json(backup);
    } catch (error) {
      return next(error);
    }
  }
}
