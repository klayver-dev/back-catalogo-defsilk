import { rateLimit } from 'express-rate-limit';

const message = (text: string) => ({ message: text, code: 'TOO_MANY_REQUESTS' });

/** Limita tentativas de login por IP (proteção contra força bruta). */
export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: message('Muitas tentativas de login. Tente novamente em alguns minutos.'),
});

export const refreshRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: message('Muitas renovações de sessão. Tente novamente em alguns minutos.'),
});
