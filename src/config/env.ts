import 'dotenv/config';
import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .transform(value => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),

  // Neon: conexão pooled para a aplicação.
  DATABASE_URL: z.string().min(1, 'DATABASE_URL não configurada.'),

  // Origens do frontend autorizadas (separadas por vírgula).
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform(value =>
      value
        .split(',')
        .map(origin => origin.trim().replace(/\/$/, ''))
        .filter(Boolean),
    ),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET deve ter pelo menos 32 caracteres.'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().max(60).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().max(90).default(7),

  // Use COOKIE_SAME_SITE=none (com COOKIE_SECURE=true) quando frontend e API estiverem em sites diferentes.
  COOKIE_SECURE: booleanFromString.optional(),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z.string().optional(),

  // Número de proxies confiáveis à frente da API (para IP real no rate limit).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  BLOB_READ_WRITE_TOKEN: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map(issue => `- ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Variáveis de ambiente inválidas:\n${issues.join('\n')}`);
}

const data = parsed.data;

export const env = {
  ...data,
  isProduction: data.NODE_ENV === 'production',
  // Cookies Secure são obrigatórios com SameSite=None e por padrão em produção.
  cookieSecure: data.COOKIE_SECURE ?? (data.NODE_ENV === 'production' || data.COOKIE_SAME_SITE === 'none'),
};

if (env.COOKIE_SAME_SITE === 'none' && !env.cookieSecure) {
  throw new Error('COOKIE_SAME_SITE=none exige COOKIE_SECURE=true.');
}
