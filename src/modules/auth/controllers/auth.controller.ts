import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../utils/app-error.ts';
import { clearRefreshCookie, getRefreshCookie, setRefreshCookie } from '../../../utils/auth-cookie.ts';
import { AuthService, type AuthSession } from '../services/auth.service.ts';

/** O refresh token nunca vai no corpo: só no cookie HttpOnly. */
function sendSession(res: Response, session: AuthSession) {
  setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);

  return res.status(200).json({
    admin: session.admin,
    accessToken: session.accessToken,
    accessTokenExpiresAt: session.accessTokenExpiresAt.toISOString(),
  });
}

export class AuthController {
  constructor(private authService: AuthService = new AuthService()) {}

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await this.authService.login(req.body, {
        userAgent: req.get('user-agent'),
        ipAddress: req.ip,
      });

      return sendSession(res, session);
    } catch (error) {
      return next(error);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await this.authService.refresh(getRefreshCookie(req));
      return sendSession(res, session);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        clearRefreshCookie(res);
      }
      return next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      await this.authService.logout(getRefreshCookie(req));
      clearRefreshCookie(res);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  }

  async me(_req: Request, res: Response, next: NextFunction) {
    try {
      const admin = await this.authService.me(res.locals.auth!.adminId);
      return res.status(200).json(admin);
    } catch (error) {
      return next(error);
    }
  }
}
