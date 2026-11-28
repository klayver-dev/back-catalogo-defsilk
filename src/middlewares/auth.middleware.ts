import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AuthService } from '../modules/auth/services/auth.service.ts';
import { AppError } from '../utils/app-error.ts';

/** Exige `Authorization: Bearer <access token>` de uma sessão ativa. */
export function createAuthMiddleware(authService: AuthService = new AuthService()): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.get('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;

    if (!token) {
      return next(new AppError('Autenticação necessária.', 401, 'UNAUTHENTICATED'));
    }

    try {
      res.locals.auth = await authService.authenticate(token);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const authMiddleware = createAuthMiddleware();
