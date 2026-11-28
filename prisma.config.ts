import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations usam a conexão direta do Neon (DIRECT_URL); a aplicação usa a pooled (DATABASE_URL).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
