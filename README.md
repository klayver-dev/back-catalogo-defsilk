# back-catalogo — API do catálogo Déf Silk

API REST em **Node.js + TypeScript + Express 5**, com **Prisma 7** sobre **PostgreSQL (Neon)**, validação com **Zod**, autenticação **JWT (access token) + refresh token rotativo** e imagens/vídeos no **Vercel Blob**. Arquitetura modular seguindo o backend de referência (routes → controllers → services → repositories).

## Estrutura

```text
prisma/            schema, migrations e seed (não destrutivo)
scripts/           create-admin.ts (cria/redefine o administrador)
src/
  app.ts, index.ts
  config/          env (validado com Zod), prisma
  middlewares/     auth, csrf, error, rate-limit, upload (multer em memória)
  routes/          agregador de rotas (público, /auth, /admin)
  modules/
    auth/          login, refresh, logout, me + sessões
    products/      catálogo público e CRUD administrativo
    categories/    listagem, criação, renomear, ordenar, excluir
    admins/        listar e cadastrar administradores (painel)
    settings/      configurações da loja + backup (JSON)
    storage/       único ponto de acesso ao Vercel Blob + validação de arquivos
  tests/integration/  teste HTTP ponta a ponta (opcional)
  utils/           AppError, tokens, cookie de refresh
```

Cada módulo tem `controllers/`, `services/`, `repositories/`, `schemas/`, `interfaces/`, `routes/` e `tests/`. Prisma só é usado nos repositories.

## Configuração

```bash
npm install            # também roda prisma generate
cp .env.example .env   # preencha as variáveis
npm run prisma:deploy  # aplica as migrations no Neon (não apaga dados)
npm run db:seed        # cria configurações e categorias iniciais se ainda não existirem
ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create
npm run dev            # http://localhost:3333
```

### Variáveis de ambiente

| Variável | Descrição |
| --- | --- |
| `DATABASE_URL` | URL **pooled** do Neon (host com `-pooler`), usada pela aplicação |
| `DIRECT_URL` | URL **direta** do Neon, usada pelas migrations |
| `CORS_ORIGINS` | Origens do frontend permitidas (vírgula) — também usadas na checagem CSRF |
| `JWT_ACCESS_SECRET` | Segredo do access token (mín. 32 caracteres) |
| `ACCESS_TOKEN_TTL_MINUTES` | Validade do access token (padrão 15) |
| `REFRESH_TOKEN_TTL_DAYS` | Validade do refresh token/sessão, renovada a cada rotação (padrão 7) |
| `COOKIE_SAME_SITE` / `COOKIE_SECURE` / `COOKIE_DOMAIN` | Cookie do refresh. Frontend e API em sites diferentes ⇒ `none` + `true` |
| `TRUST_PROXY` | Nº de proxies à frente da API (IP real para rate limit) |
| `BLOB_READ_WRITE_TOKEN` | Token do Vercel Blob (somente backend) |

Migrations: use `npm run prisma:migrate` apenas em desenvolvimento para criar novas migrations; em Neon use `prisma:deploy`. Nunca use `migrate reset`.

## Autenticação

- **Login** (`POST /auth/login`): valida credenciais (bcrypt), cria uma **sessão** no banco e devolve `{ admin, accessToken, accessTokenExpiresAt }`. O refresh token vai **somente** no cookie `defsilk_refresh` (`HttpOnly`, `Secure` em produção, `SameSite` configurável, `Path=/auth`).
- **Access token**: JWT HS256 curto (`sub` = admin, `sid` = sessão). O middleware valida a assinatura **e** se a sessão continua ativa, então logout/revogação valem na hora.
- **Refresh token**: valor aleatório opaco; o banco guarda apenas o **hash SHA-256**. Cada `POST /auth/refresh` consome o token atual (marcado `usedAt`) e emite um novo de forma atômica (rotação).
- **Reutilização**: se um token já rotacionado/revogado for apresentado, a sessão inteira é revogada (`REUSE_DETECTED`), invalidando também o token mais recente e os access tokens daquela sessão.
- **Logout** (`POST /auth/logout`): revoga a sessão (`LOGOUT`) e limpa o cookie.
- **CSRF**: as rotas que usam o cookie exigem o cabeçalho `X-CSRF-Protection: 1` e, quando o navegador envia `Origin`, ela precisa estar em `CORS_ORIGINS`. As demais rotas usam `Authorization: Bearer` (não é enviado automaticamente pelo navegador).
- **Rate limit** em login (10 falhas/15 min por IP) e refresh.
- Não há cadastro público de administradores. O primeiro é criado com `npm run admin:create`; depois, qualquer administrador logado cadastra outros pelo painel (Administradores).

## Endpoints

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| GET | `/health` | público | status |
| GET | `/settings` | público | configurações da loja |
| GET | `/categories` | público | categorias ordenadas |
| GET | `/products` | público | produtos visíveis |
| GET | `/products/:id` | público | produto visível |
| POST | `/auth/login` | público | `{ email, password }` |
| POST | `/auth/refresh` | cookie + CSRF | rotaciona a sessão |
| POST | `/auth/logout` | cookie + CSRF | encerra a sessão |
| GET | `/auth/me` | Bearer | administrador autenticado |
| GET | `/admin/products` | Bearer | todos os produtos |
| GET | `/admin/products/:id` | Bearer | produto (inclui ocultos) |
| POST | `/admin/products` | Bearer | multipart: `data` (JSON) + `images[]` (até 3) + `video` |
| PUT | `/admin/products/:id` | Bearer | idem, substitui o produto |
| PATCH | `/admin/products/:id/visibility` | Bearer | `{ active }` |
| DELETE | `/admin/products/:id` | Bearer | exclui produto e mídias |
| GET | `/admin/categories` | Bearer | categorias com `productCount` |
| POST | `/admin/categories` | Bearer | `{ name }` |
| PATCH | `/admin/categories/:id` | Bearer | `{ name }` |
| PUT | `/admin/categories/order` | Bearer | `{ ids: [...] }` (todas, na nova ordem) |
| DELETE | `/admin/categories/:id` | Bearer | 409 se houver produtos |
| GET | `/admin/admins` | Bearer | lista administradores (sem senha) |
| POST | `/admin/admins` | Bearer | `{ name, email, password }` cadastra administrador (senha mín. 6) |
| PATCH | `/admin/admins/:id` | Bearer | `{ name, email, password? }` edita; senha vazia mantém a atual, senha nova encerra as outras sessões |
| DELETE | `/admin/admins/:id` | Bearer | exclui (não permite a própria conta nem o último administrador) |
| PUT | `/admin/settings` | Bearer | atualiza configurações |
| GET | `/admin/backup` | Bearer | exporta tudo em JSON |
| GET | `/admin/quotes` | Bearer | orçamentos (resumo, status, visualizações) |
| POST | `/admin/quotes` | Bearer | cria orçamento (versão 1 em rascunho) com itens |
| GET | `/admin/quotes/:id` | Bearer | detalhes: versões, itens, histórico |
| PUT | `/admin/quotes/:id/draft` | Bearer | salva o rascunho (dados + itens; adiciona/remove produtos) |
| DELETE | `/admin/quotes/:id/draft` | Bearer | descarta o rascunho de uma nova versão |
| POST | `/admin/quotes/:id/publish` | Bearer | publica o rascunho: gera o link (token) e status ENVIADO |
| POST | `/admin/quotes/:id/versions` | Bearer | abre nova versão a partir da publicada |
| POST | `/admin/quotes/:id/duplicate` | Bearer | novo orçamento copiando a versão mais recente |
| DELETE | `/admin/quotes/:id` | Bearer | exclui com versões e histórico; se publicado, o link passa a responder 404 |
| GET | `/quotes/:token` | público | orçamento publicado, sem ids internos |
| POST | `/quotes/:token/views` | público | `{ visitId }` registra abertura (1 por visita a cada 30 min) |
| POST | `/quotes/:token/accept` | público | `{ name }` aceita (bloqueado se vencido ou já respondido) |
| POST | `/quotes/:token/reject` | público | `{ reason? }` recusa |

Erros seguem `{ message, code?, issues?: [{ path, message }] }`.

### Payload de produto (`data`)

```json
{
  "name": "Tag Colar + Par", "categoryId": "<uuid>", "dimension": "8,8 x 4,8cm",
  "leadTime": "7 a 10 dias úteis", "description": "...", "active": true,
  "tiers": [{ "quantity": 100, "price": 155 }],
  "groups": [{ "name": "Papel", "options": [{ "label": "Couchê 250g", "extraPrice": 0 }] }],
  "images": [{ "source": "existing", "id": "<uuid>" }, { "source": "upload", "index": 0 }],
  "video": { "type": "url", "url": "https://youtu.be/..." }
}
```

`images` define a ordem final (a primeira é a capa). `video` pode ser `null`, `{ type: "url", url }` ou `{ type: "file", source: "existing" | "upload" }`.

### Orçamentos

- Valores em **centavos** (inteiros); desconto geral `FIXED` em centavos ou `PERCENT` em pontos-base (1250 = 12,50%), arredondado meio-para-cima só com inteiros. Totais enviados pelo navegador são ignorados: o servidor recalcula tudo.
- Status: `DRAFT` → `SENT` (publicado) → `VIEWED` (primeira abertura) → `ACCEPTED`/`REJECTED`; `EXPIRED` quando passa a validade (aplicado ao listar/abrir).
- Versões: no máximo um rascunho e uma publicada por orçamento. Publicar uma nova versão marca a anterior como `SUPERSEDED` (fica no histórico), mantém o mesmo link e zera a resposta do cliente.
- Itens guardam um snapshot (nome, descrição, foto, preço). Fotos referenciadas por orçamentos não são apagadas do Blob quando o produto muda ou é excluído.
- Link público: token aleatório de 192 bits (`base64url`, 32 caracteres); token inválido responde 404. Rotas públicas com rate limit e `Cache-Control: no-store`.
- Publicar, registrar visualização e responder usam transação com `SELECT ... FOR UPDATE` no orçamento.

## Imagens e vídeos (Vercel Blob)

- Upload sempre pelo backend; o token nunca vai para o frontend.
- Tipo validado pelo **conteúdo** do arquivo: imagens JPG/PNG/WEBP até 5 MB, vídeo MP4/WEBM/MOV até 50 MB.
- Nome gerado no servidor (`products/images/<uuid>.<ext>`); o banco guarda `url` e `pathname`.
- Criação/edição: novos arquivos sobem primeiro; se o banco falhar, eles são removidos. Arquivos substituídos/removidos só são apagados **depois** que o registro foi atualizado. Exclusão do produto remove suas mídias.
- Falhas ao apagar do Blob após o banco já estar consistente são registradas no log com o `pathname`.

## Testes

```bash
npm run test:run                       # unitários (serviços com repositórios em memória)
RUN_INTEGRATION=1 npm run test:integration   # HTTP + banco do .env (cria e remove os próprios dados)
npm run typecheck
```

Para desenvolvimento sem Neon, `npx prisma dev` sobe um Postgres local; aponte `DATABASE_URL`/`DIRECT_URL` para a URL exibida.
