import 'dotenv/config';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Valores fixos para testes unitários; o banco só é usado pelos testes de integração (RUN_INTEGRATION=1).
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
      CORS_ORIGINS: 'http://localhost:3000',
      DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://teste:teste@localhost:5432/teste',
    },
  },
});
