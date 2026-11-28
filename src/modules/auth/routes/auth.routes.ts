import { Router, type RequestHandler } from 'express';
import { authMiddleware } from '../../../middlewares/auth.middleware.ts';
import { csrfProtection } from '../../../middlewares/csrf.middleware.ts';
import { loginRateLimit, refreshRateLimit } from '../../../middlewares/rate-limit.middleware.ts';
import { AuthController } from '../controllers/auth.controller.ts';

export function createAuthRoutes(
  controller: AuthController = new AuthController(),
  requireAuth: RequestHandler = authMiddleware,
) {
  const authRoutes = Router();

  authRoutes.post('/login', loginRateLimit, (req, res, next) => controller.login(req, res, next));
  authRoutes.post('/refresh', refreshRateLimit, csrfProtection, (req, res, next) =>
    controller.refresh(req, res, next),
  );
  authRoutes.post('/logout', csrfProtection, (req, res, next) => controller.logout(req, res, next));
  authRoutes.get('/me', requireAuth, (req, res, next) => controller.me(req, res, next));

  return authRoutes;
}
