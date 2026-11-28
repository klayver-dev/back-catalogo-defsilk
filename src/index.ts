import app from './app.ts';
import { env } from './config/env.ts';

app.listen(env.PORT, () => {
  console.log(`API do catálogo rodando na porta ${env.PORT}`);
});
