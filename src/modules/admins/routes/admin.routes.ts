import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.ts';

/** Montadas sob /admin/admins (o grupo /admin já exige autenticação). */
export function createAdminUserRoutes(controller: AdminController = new AdminController()) {
  const routes = Router();

  routes.get('/', (req, res, next) => controller.list(req, res, next));
  routes.post('/', (req, res, next) => controller.create(req, res, next));
  routes.patch('/:id', (req, res, next) => controller.update(req, res, next));
  routes.delete('/:id', (req, res, next) => controller.delete(req, res, next));

  return routes;
}
