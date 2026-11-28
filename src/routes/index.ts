import { Router, type NextFunction, type Request, type Response } from 'express';
import { authMiddleware } from '../middlewares/auth.middleware.ts';
import { createAdminUserRoutes } from '../modules/admins/routes/admin.routes.ts';
import { createAuthRoutes } from '../modules/auth/routes/auth.routes.ts';
import {
  createAdminCategoryRoutes,
  createPublicCategoryRoutes,
} from '../modules/categories/routes/category.routes.ts';
import {
  createAdminProductRoutes,
  createPublicProductRoutes,
} from '../modules/products/routes/product.routes.ts';
import {
  createAdminSettingsRoutes,
  createPublicSettingsRoutes,
} from '../modules/settings/routes/settings.routes.ts';

// Respostas autenticadas nunca devem ser guardadas em cache.
function noStore(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

const routes = Router();

// Público (catálogo)
routes.use('/products', createPublicProductRoutes());
routes.use('/categories', createPublicCategoryRoutes());
routes.use('/settings', createPublicSettingsRoutes());

// Sessão
routes.use('/auth', noStore, createAuthRoutes());

// Administração: tudo sob /admin exige access token válido de uma sessão ativa.
const admin = Router();
admin.use(noStore, authMiddleware);
admin.use('/products', createAdminProductRoutes());
admin.use('/categories', createAdminCategoryRoutes());
admin.use('/admins', createAdminUserRoutes());
admin.use(createAdminSettingsRoutes());
routes.use('/admin', admin);

export default routes;
