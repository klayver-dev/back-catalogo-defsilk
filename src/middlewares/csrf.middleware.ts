import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { AppError } from '../utils/app-error.ts';

export const CSRF_HEADER = 'x-csrf-protection';

/**
 * Proteção CSRF para as rotas que usam o cookie de refresh.
 * - Exige um cabeçalho customizado: formulários/links de outro site não conseguem enviá-lo,
 *   e um fetch cross-origin com ele dispara preflight, que o CORS restrito bloqueia.
 * - Quando o navegador informa a origem, ela precisa estar na lista de origens permitidas.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (req.get(CSRF_HEADER) !== '1') {
    return next(new AppError('Requisição bloqueada.', 403, 'CSRF_REJECTED'));
  }

  const origin = req.get('origin');

  if (origin && !env.CORS_ORIGINS.includes(origin)) {
    return next(new AppError('Origem não permitida.', 403, 'CSRF_REJECTED'));
  }

  return next();
}
