import { Router } from 'express';
import { SettingsController } from '../controllers/settings.controller.ts';

export function createPublicSettingsRoutes(controller: SettingsController = new SettingsController()) {
  const routes = Router();
  routes.get('/', (req, res, next) => controller.get(req, res, next));
  return routes;
}

export function createAdminSettingsRoutes(controller: SettingsController = new SettingsController()) {
  const routes = Router();
  routes.put('/settings', (req, res, next) => controller.update(req, res, next));
  routes.get('/backup', (req, res, next) => controller.backup(req, res, next));
  return routes;
}
