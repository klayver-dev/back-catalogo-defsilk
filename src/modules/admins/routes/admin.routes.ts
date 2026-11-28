import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.ts';

/** Montadas sob /admin/admins (o grupo /admin já exige autenticação). */
export function createAdminUserRoutes(controller: AdminController = new AdminController()) {
  const routes = Router();

  routes.get('/', (req, res, next) => controller.list(req, res, next));
  routes.post('/', (req, res, next) => controller.create(req, res, next));

  return routes;
}
