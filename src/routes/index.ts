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
import { createAdminQuoteRoutes, createPublicQuoteRoutes } from '../modules/quotes/routes/quote.routes.ts';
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
// Configurações mudam pelo painel e precisam aparecer na hora: sem cache.
routes.use('/settings', noStore, createPublicSettingsRoutes());
// Orçamento pelo link exclusivo (token aleatório). Sempre atual: status muda com a resposta do cliente.
routes.use('/quotes', noStore, createPublicQuoteRoutes());

// Sessão
routes.use('/auth', noStore, createAuthRoutes());

// Administração: tudo sob /admin exige access token válido de uma sessão ativa.
const admin = Router();
admin.use(noStore, authMiddleware);
admin.use('/products', createAdminProductRoutes());
admin.use('/categories', createAdminCategoryRoutes());
admin.use('/admins', createAdminUserRoutes());
admin.use('/quotes', createAdminQuoteRoutes());
admin.use(createAdminSettingsRoutes());
routes.use('/admin', admin);

export default routes;
