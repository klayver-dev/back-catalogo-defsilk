import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.ts';

export const REFRESH_COOKIE_NAME = 'defsilk_refresh';

// O cookie só é enviado para as rotas de sessão (/auth/refresh e /auth/logout).
const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: env.COOKIE_SAME_SITE,
  path: '/auth',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

export function setRefreshCookie(res: Response, refreshToken: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...baseOptions, expires: expiresAt });
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions);
}

export function getRefreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
