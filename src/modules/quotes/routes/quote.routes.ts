import { Router } from 'express';
import { quoteDecisionRateLimit, quotePublicRateLimit } from '../../../middlewares/rate-limit.middleware.ts';
import { QuoteController } from '../controllers/quote.controller.ts';

/** Link público do cliente: só leitura, registro de visualização e a resposta (aceitar/recusar). */
export function createPublicQuoteRoutes(controller: QuoteController = new QuoteController()) {
  const routes = Router();

  routes.get('/:token', quotePublicRateLimit, controller.getPublic);
  routes.post('/:token/views', quotePublicRateLimit, controller.registerView);
  routes.post('/:token/accept', quoteDecisionRateLimit, controller.accept);
  routes.post('/:token/reject', quoteDecisionRateLimit, controller.reject);

  return routes;
}

/** Rotas administrativas (montadas sob /admin, que já exige autenticação). */
export function createAdminQuoteRoutes(controller: QuoteController = new QuoteController()) {
  const routes = Router();

  routes.get('/', controller.list);
  routes.post('/', controller.create);
  routes.get('/:id', controller.get);
  routes.put('/:id/draft', controller.updateDraft);
  routes.delete('/:id/draft', controller.discardDraft);
  routes.post('/:id/publish', controller.publish);
  routes.post('/:id/versions', controller.createVersion);
  routes.post('/:id/duplicate', controller.duplicate);
  routes.delete('/:id', controller.delete);

  return routes;
}
