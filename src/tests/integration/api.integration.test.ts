/**
 * Teste de integração HTTP contra o banco configurado em DATABASE_URL.
 * Só roda com RUN_INTEGRATION=1. Cria e remove os próprios registros (admin, categoria e produtos de teste).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../app.ts';
import { prisma } from '../../config/prisma.ts';
import { AuthService } from '../../modules/auth/services/auth.service.ts';

const run = process.env.RUN_INTEGRATION === '1';
const ORIGIN = 'http://localhost:3000';
const email = `integracao-${randomUUID()}@teste.local`;
const password = 'senha-de-integracao-123';
const newAdminEmail = `novo-admin-${randomUUID()}@teste.local`;
const categoryName =`Categoria teste ${randomUUID().slice(0, 8)}`;

function refreshCookie(res: request.Response) {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  return cookies.find(cookie => cookie.startsWith('defsilk_refresh='));
}

const cookieValue = (setCookie: string) => setCookie.split(';')[0];

const refresh = (cookie?: string) => {
  const req = request(app).post('/auth/refresh').set('Origin', ORIGIN).set('X-CSRF-Protection', '1');
  return cookie ? req.set('Cookie', cookie) : req;
};

describe.runIf(run)('API (integração)', () => {
  let adminId: string;

  beforeAll(async () => {
    const { admin } = await new AuthService().upsertAdmin({ name: 'Integração', email, password });
    adminId = admin.id;
  });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { category: { name: categoryName } } });
    await prisma.category.deleteMany({ where: { name: categoryName } });
    await prisma.admin.deleteMany({ where: { OR: [{ id: adminId }, { email: newAdminEmail }] } }); // sessões saem em cascata
    await prisma.$disconnect();
  });

  it('administrador autenticado cadastra outro que consegue entrar', async () => {
    expect((await request(app).post('/admin/admins').send({})).status).toBe(401);

    const login = await request(app).post('/auth/login').send({ email, password });
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };

    const created = await request(app)
      .post('/admin/admins')
      .set(auth)
      .send({ name: 'Novo admin', email: newAdminEmail, password: 'senha-do-novo-admin' });
    expect(created.status).toBe(201);
    expect(created.body).not.toHaveProperty('passwordHash');
    expect((await request(app).post('/admin/admins').set(auth).send({ name: 'X', email: newAdminEmail, password: 'senha-do-novo-admin' })).status).toBe(409);

    const list = await request(app).get('/admin/admins').set(auth);
    expect(list.body.map((a: { email: string }) => a.email)).toContain(newAdminEmail);
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|\$2[aby]\$/);

    const newLogin = await request(app).post('/auth/login').send({ email: newAdminEmail, password: 'senha-do-novo-admin' });
    expect(newLogin.status).toBe(200);
  });

  it('fluxo de sessão: login, acesso, rotação, reutilização e logout', async () => {
    const startedAt = new Date();
    const bad = await request(app).post('/auth/login').send({ email, password: 'errada' });
    expect(bad.status).toBe(401);

    const login = await request(app).post('/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ admin: { email }, accessToken: expect.any(String) });
    expect(JSON.stringify(login.body)).not.toMatch(/refresh/i);

    const setCookie = refreshCookie(login)!;
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Path=\/auth/);
    expect(setCookie).toMatch(/SameSite=Lax/);

    // Rotas administrativas exigem access token
    expect((await request(app).get('/admin/products')).status).toBe(401);
    const authorized = await request(app).get('/admin/products').set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(authorized.status).toBe(200);

    // CSRF: sem cabeçalho ou com origem desconhecida é bloqueado
    expect((await request(app).post('/auth/refresh').set('Cookie', cookieValue(setCookie))).status).toBe(403);
    expect(
      (await refresh(cookieValue(setCookie)).set('Origin', 'https://site-malicioso.test')).status,
    ).toBe(403);

    // Rotação
    const rotated = await refresh(cookieValue(setCookie));
    expect(rotated.status).toBe(200);
    const rotatedCookie = refreshCookie(rotated)!;
    expect(cookieValue(rotatedCookie)).not.toBe(cookieValue(setCookie));

    // Reutilização do token antigo revoga a sessão inteira
    const reused = await refresh(cookieValue(setCookie));
    expect(reused.status).toBe(401);
    expect(reused.body.code).toBe('REFRESH_TOKEN_REUSED');
    expect((await refresh(cookieValue(rotatedCookie))).status).toBe(401);
    const afterReuse = await request(app).get('/admin/products').set('Authorization', `Bearer ${rotated.body.accessToken}`);
    expect(afterReuse.status).toBe(401);

    // Logout revoga e limpa o cookie
    const second = await request(app).post('/auth/login').send({ email, password });
    const secondCookie = cookieValue(refreshCookie(second)!);
    const logout = await request(app)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Protection', '1')
      .set('Cookie', secondCookie);
    expect(logout.status).toBe(204);
    expect(refreshCookie(logout)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await refresh(secondCookie)).status).toBe(401);

    const sessions = await prisma.session.findMany({ where: { adminId, createdAt: { gte: startedAt } }, orderBy: { createdAt: 'asc' } });
    expect(sessions.map(session => session.revokedReason)).toEqual(['REUSE_DETECTED', 'LOGOUT']);
  });

  it('CRUD de categorias e produtos com persistência', async () => {
    const login = await request(app).post('/auth/login').send({ email, password });
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };

    const category = await request(app).post('/admin/categories').set(auth).send({ name: categoryName });
    expect(category.status).toBe(201);
    expect((await request(app).post('/admin/categories').set(auth).send({ name: categoryName })).status).toBe(409);

    const data = {
      name: 'Produto de integração',
      categoryId: category.body.id,
      dimension: '5,0 x 9,0cm',
      leadTime: '7 a 10 dias úteis',
      description: 'Teste',
      active: true,
      tiers: [{ quantity: 100, price: 130.5 }],
      groups: [{ name: 'Papel', options: [{ label: 'Couchê', extraPrice: 0 }] }],
      images: [],
      video: { type: 'url', url: 'https://youtu.be/abcdefghijk' },
    };

    const invalid = await request(app)
      .post('/admin/products')
      .set(auth)
      .field('data', JSON.stringify({ ...data, name: '' }));
    expect(invalid.status).toBe(400);
    expect(invalid.body.issues?.[0]?.path).toBe('name');

    const created = await request(app).post('/admin/products').set(auth).field('data', JSON.stringify(data));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: data.name, tiers: [{ quantity: 100, price: 130.5 }] });

    const publicList = await request(app).get('/products');
    expect(publicList.body.some((p: { id: string }) => p.id === created.body.id)).toBe(true);

    const hidden = await request(app)
      .patch(`/admin/products/${created.body.id}/visibility`)
      .set(auth)
      .send({ active: false });
    expect(hidden.body.active).toBe(false);
    expect((await request(app).get(`/products/${created.body.id}`)).status).toBe(404);

    const updated = await request(app)
      .put(`/admin/products/${created.body.id}`)
      .set(auth)
      .field('data', JSON.stringify({ ...data, name: 'Produto editado', tiers: [{ quantity: 250, price: 200 }, { quantity: 100, price: 120 }] }));
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('Produto editado');
    expect(updated.body.tiers.map((t: { quantity: number }) => t.quantity)).toEqual([100, 250]);

    // Categoria com produto não pode ser excluída
    expect((await request(app).delete(`/admin/categories/${category.body.id}`).set(auth)).status).toBe(409);

    expect((await request(app).delete(`/admin/products/${created.body.id}`).set(auth)).status).toBe(204);
    expect((await request(app).get(`/admin/products/${created.body.id}`).set(auth)).status).toBe(404);
    expect((await request(app).delete(`/admin/categories/${category.body.id}`).set(auth)).status).toBe(204);
  });

  it('upload sem token do Blob configurado falha sem criar o produto', async () => {
    if (process.env.BLOB_READ_WRITE_TOKEN) return; // coberto pelo teste manual com Blob real

    const login = await request(app).post('/auth/login').send({ email, password });
    const category = await request(app)
      .post('/admin/categories')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ name: categoryName });

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const res = await request(app)
      .post('/admin/products')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .field(
        'data',
        JSON.stringify({
          name: 'Com foto',
          categoryId: category.body.id,
          tiers: [{ quantity: 100, price: 10 }],
          images: [{ source: 'upload', index: 0 }],
        }),
      )
      .attach('images', png, { filename: 'foto.png', contentType: 'image/png' });

    expect(res.status).toBe(503);
    expect(await prisma.product.count({ where: { categoryId: category.body.id } })).toBe(0);
  });
});
