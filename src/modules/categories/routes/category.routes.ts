import { Router } from 'express';
import { CategoryController } from '../controllers/category.controller.ts';

export function createPublicCategoryRoutes(controller: CategoryController = new CategoryController()) {
  const routes = Router();
  routes.get('/', (req, res, next) => controller.list(req, res, next));
  return routes;
}

export function createAdminCategoryRoutes(controller: CategoryController = new CategoryController()) {
  const routes = Router();

  routes.get('/', (req, res, next) => controller.listAdmin(req, res, next));
  routes.post('/', (req, res, next) => controller.create(req, res, next));
  routes.put('/order', (req, res, next) => controller.reorder(req, res, next));
  routes.patch('/:id', (req, res, next) => controller.rename(req, res, next));
  routes.delete('/:id', (req, res, next) => controller.delete(req, res, next));

  return routes;
}
