import { Router } from 'express';
import { productMediaUpload } from '../../../middlewares/upload.middleware.ts';
import { ProductController } from '../controllers/product.controller.ts';

/** Rotas públicas: somente produtos visíveis. */
export function createPublicProductRoutes(controller: ProductController = new ProductController()) {
  const routes = Router();

  routes.get('/', (req, res, next) => controller.listPublic(req, res, next));
  routes.get('/:id', (req, res, next) => controller.getPublic(req, res, next));

  return routes;
}

/** Rotas administrativas (montadas sob /admin, que já exige autenticação). */
export function createAdminProductRoutes(controller: ProductController = new ProductController()) {
  const routes = Router();

  routes.get('/', (req, res, next) => controller.listAdmin(req, res, next));
  routes.get('/:id', (req, res, next) => controller.getAdmin(req, res, next));
  routes.post('/', productMediaUpload, (req, res, next) => controller.create(req, res, next));
  routes.post('/media/cleanup', (req, res, next) => controller.cleanupMedia(req, res, next));
  routes.put('/:id', productMediaUpload, (req, res, next) => controller.update(req, res, next));
  routes.patch('/:id/visibility', (req, res, next) => controller.setVisibility(req, res, next));
  routes.delete('/:id', (req, res, next) => controller.delete(req, res, next));

  return routes;
}
