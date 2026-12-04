import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { QuoteService, VIEW_WINDOW_MS } from '../services/quote.service.ts';
import { QuoteRepositoryInMemory } from './quote-repository-in-memory.ts';

const SACOLA = randomUUID();
const CAIXA = randomUUID();

function draft(overrides: Record<string, unknown> = {}) {
  return {
    client: 'João da Silva',
    title: 'Sacolas personalizadas',
    description: 'Orçamento para o evento de dezembro.',
    issueDate: '2026-12-03',
    validUntil: '2026-12-18',
    deliveryTime: '10 dias úteis',
    paymentTerms: '50% na aprovação e 50% na entrega',
    notes: '',
    discountType: 'FIXED',
    discountValue: 0,
    items: [
      { productId: SACOLA, name: 'Sacola Sorriso', description: '20x30', unitLabel: 'lote c/ 100 un.', quantity: 2, unitPriceCents: 15_000, discountCents: 1_000 },
      { productId: CAIXA, name: 'Caixa Kraft', unitLabel: 'lote c/ 50 un.', quantity: 1, unitPriceCents: 9_990 },
    ],
    ...overrides,
  };
}

describe('QuoteService', () => {
  let repo: QuoteRepositoryInMemory;
  let now: Date;
  let service: QuoteService;
  let tokens = 0;

  beforeEach(() => {
    repo = new QuoteRepositoryInMemory();
    repo.products.set(SACOLA, { id: SACOLA, name: 'Sacola Sorriso', imageUrl: 'https://blob/sacola-v1.jpg', imagePathname: 'products/images/sacola-v1.jpg' });
    repo.products.set(CAIXA, { id: CAIXA, name: 'Caixa Kraft', imageUrl: null, imagePathname: null });
    now = new Date('2026-12-03T15:00:00Z');
    service = new QuoteService(repo, () => now, () => `token-${String(++tokens).padStart(26, '0')}`);
  });

  const publishNew = async (overrides = {}) => {
    const quote = await service.create(draft(overrides));
    return service.publish(quote.id);
  };

  describe('cadastro e cálculos', () => {
    it('cria rascunho com cliente em texto livre (pessoa ou empresa) e totais calculados no servidor', async () => {
      const person = await service.create(draft({ totalCents: 1, subtotalCents: 1 }));
      const company = await service.create(draft({ client: 'Empresa ABC Ltda.' }));

      expect(person).toMatchObject({ number: 1, status: 'DRAFT', client: 'João da Silva', draftVersion: 1, activeVersion: null, publicToken: null });
      expect(company).toMatchObject({ number: 2, client: 'Empresa ABC Ltda.' });
      // 2 × 150,00 − 10,00 + 99,90 = 389,90 (os totais enviados pelo navegador são ignorados)
      expect(person.versions[0]).toMatchObject({ subtotalCents: 39_990, itemsDiscountCents: 1_000, discountCents: 0, totalCents: 38_990 });
      expect(person.versions[0].items[0]).toMatchObject({ totalCents: 29_000, imageUrl: 'https://blob/sacola-v1.jpg', productId: SACOLA });
      expect(person.events.map(e => e.type).sort()).toEqual(['CREATED', 'ITEM_ADDED', 'ITEM_ADDED']);
    });

    it('aplica desconto geral percentual sobre o valor com descontos dos itens', async () => {
      const quote = await service.create(draft({ discountType: 'PERCENT', discountValue: 1000 }));
      expect(quote.versions[0]).toMatchObject({ discountCents: 3899, totalCents: 35_091 });
    });

    it('valida cliente, quantidades, preços, descontos e produtos', async () => {
      await expect(service.create(draft({ client: '  ' }))).rejects.toThrow('Informe o cliente');
      const item = draft().items[0];
      await expect(service.create(draft({ items: [{ ...item, quantity: 0 }] }))).rejects.toThrow('quantidade mínima');
      await expect(service.create(draft({ items: [{ ...item, unitPriceCents: -5 }] }))).rejects.toThrow('negativo');
      await expect(service.create(draft({ items: [{ ...item, unitPriceCents: 10.5 }] }))).rejects.toThrow('centavos');
      await expect(service.create(draft({ items: [{ ...item, discountCents: 30_001 }] }))).rejects.toThrow('desconto do item');
      await expect(service.create(draft({ discountValue: 999_999 }))).rejects.toThrow('desconto geral');
      await expect(service.create(draft({ items: [{ ...item, productId: randomUUID() }] }))).rejects.toThrow('não existe mais');
      await expect(service.create(draft({ validUntil: '2026-12-01' }))).rejects.toThrow('validade');
    });

    it('edita o rascunho mantendo a foto do snapshot e registra itens adicionados/removidos', async () => {
      const quote = await service.create(draft());
      const [sacola, caixa] = quote.versions[0].items;
      // O produto muda de foto no catálogo depois de entrar no orçamento.
      repo.products.set(SACOLA, { ...repo.products.get(SACOLA)!, imageUrl: 'https://blob/sacola-v2.jpg', imagePathname: 'products/images/sacola-v2.jpg' });

      const updated = await service.updateDraft(quote.id, {
        ...draft({ client: 'Loja Exemplo' }),
        items: [{ ...sacola, quantity: 5 }, { productId: SACOLA, name: 'Sacola Sorriso (cor)', quantity: 1, unitPriceCents: 100 }],
      });

      const items = updated.versions[0].items;
      expect(updated.client).toBe('Loja Exemplo');
      expect(items[0]).toMatchObject({ quantity: 5, imageUrl: 'https://blob/sacola-v1.jpg' });
      expect(items[1].imageUrl).toBe('https://blob/sacola-v2.jpg');
      const descriptions = updated.events.map(e => e.description);
      expect(descriptions).toContain(`Produto removido: ${caixa.name}.`);
      expect(descriptions).toContain('Produto adicionado: Sacola Sorriso (cor).');
    });
  });

  describe('publicação e link público', () => {
    it('publica com token aleatório, status ENVIADO e congela a versão', async () => {
      const quote = await publishNew();
      expect(quote).toMatchObject({ status: 'SENT', activeVersion: 1, draftVersion: null, publishedAt: now.toISOString() });
      expect(quote.publicToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(quote.events[0].type).toBe('PUBLISHED');
      await expect(service.updateDraft(quote.id, draft())).rejects.toMatchObject({ statusCode: 409, code: 'NO_DRAFT' });
    });

    it('exige título, produtos e validade futura para publicar', async () => {
      const noTitle = await service.create(draft({ title: '' }));
      await expect(service.publish(noTitle.id)).rejects.toThrow('título');
      const noItems = await service.create(draft({ items: [] }));
      await expect(service.publish(noItems.id)).rejects.toThrow('pelo menos um produto');
      const old = await service.create(draft({ issueDate: '2026-11-01', validUntil: '2026-11-30' }));
      await expect(service.publish(old.id)).rejects.toThrow('validade já passou');
    });

    it('a página pública mostra só os dados do orçamento, sem ids, token ou contagens', async () => {
      const quote = await publishNew();
      const page = await service.getPublic(quote.publicToken);
      expect(page).toMatchObject({ number: 1, version: 1, status: 'OPEN', client: 'João da Silva', totalCents: 38_990 });
      const json = JSON.stringify(page);
      expect(json).not.toContain(quote.id);
      expect(json).not.toContain(quote.publicToken!);
      expect(json).not.toMatch(/productId|viewCount|imagePathname|"id"/);
    });

    it('token inválido, inexistente ou de rascunho responde 404', async () => {
      await expect(service.getPublic('curto')).rejects.toMatchObject({ statusCode: 404 });
      await expect(service.getPublic('x'.repeat(32))).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('visualizações', () => {
    it('conta a abertura uma vez por visita dentro de 30 minutos e muda para VISUALIZADO', async () => {
      const quote = await publishNew();
      const visit = randomUUID();

      expect(await service.registerView(quote.publicToken, { visitId: visit })).toEqual({ counted: true });
      expect(await service.registerView(quote.publicToken, { visitId: visit })).toEqual({ counted: false });
      now = new Date(now.getTime() + VIEW_WINDOW_MS + 1000);
      expect(await service.registerView(quote.publicToken, { visitId: visit })).toEqual({ counted: true });
      expect(await service.registerView(quote.publicToken, { visitId: randomUUID() })).toEqual({ counted: true });

      const detail = await service.get(quote.id);
      expect(detail).toMatchObject({ status: 'VIEWED', viewCount: 3, firstViewedAt: '2026-12-03T15:00:00.000Z' });
      expect(detail.lastViewedAt).toBe(now.toISOString());
      await expect(service.registerView(quote.publicToken, { visitId: 'nao-uuid' })).rejects.toThrow('Visita inválida');
    });

    it('a primeira abertura de uma versão nova conta e volta para VISUALIZADO, mesmo na mesma visita', async () => {
      const quote = await publishNew();
      const visit = randomUUID();
      await service.registerView(quote.publicToken, { visitId: visit });
      await service.createVersion(quote.id);
      now = new Date(now.getTime() + 60_000);
      expect(await service.publish(quote.id)).toMatchObject({ status: 'SENT', activeVersion: 2 });

      now = new Date(now.getTime() + 60_000);
      expect(await service.registerView(quote.publicToken, { visitId: visit })).toEqual({ counted: true });
      expect(await service.get(quote.id)).toMatchObject({ status: 'VIEWED', viewCount: 2 });
    });

    it('visualizar depois da decisão só incrementa a contagem', async () => {
      const quote = await publishNew();
      await service.accept(quote.publicToken, { name: 'Maria Souza' });
      await service.registerView(quote.publicToken, { visitId: randomUUID() });
      expect(await service.get(quote.id)).toMatchObject({ status: 'ACCEPTED', viewCount: 1 });
    });
  });

  describe('respostas do cliente', () => {
    it('aceita com nome do responsável e impede novas respostas', async () => {
      const quote = await publishNew();
      await expect(service.accept(quote.publicToken, { name: '' })).rejects.toThrow('nome de quem está aprovando');

      const page = await service.accept(quote.publicToken, { name: 'Maria Souza' });
      expect(page).toMatchObject({ status: 'ACCEPTED', decision: { name: 'Maria Souza', at: now.toISOString() } });
      await expect(service.accept(quote.publicToken, { name: 'Outra' })).rejects.toMatchObject({ statusCode: 409, code: 'ALREADY_DECIDED' });
      await expect(service.reject(quote.publicToken, {})).rejects.toMatchObject({ code: 'ALREADY_DECIDED' });
      expect((await service.get(quote.id)).decisionName).toBe('Maria Souza');
    });

    it('recusa com motivo opcional e não permite aceitar depois', async () => {
      const quote = await publishNew();
      await service.reject(quote.publicToken, { reason: 'Preço acima do orçamento' });
      const detail = await service.get(quote.id);
      expect(detail).toMatchObject({ status: 'REJECTED', decisionReason: 'Preço acima do orçamento' });
      expect(detail.events[0].description).toContain('Preço acima do orçamento');
      await expect(service.accept(quote.publicToken, { name: 'Maria' })).rejects.toMatchObject({ code: 'ALREADY_DECIDED' });
    });

    it('expira após a validade, registra no histórico e não deixa aceitar', async () => {
      const quote = await publishNew({ validUntil: '2026-12-05' });
      now = new Date('2026-12-05T23:00:00Z'); // ainda 05/12 no Brasil
      expect((await service.getPublic(quote.publicToken)).status).toBe('OPEN');

      now = new Date('2026-12-06T12:00:00Z');
      expect((await service.getPublic(quote.publicToken)).status).toBe('EXPIRED');
      await expect(service.accept(quote.publicToken, { name: 'Maria' })).rejects.toMatchObject({ statusCode: 409, code: 'QUOTE_EXPIRED' });
      const detail = await service.get(quote.id);
      expect(detail.status).toBe('EXPIRED');
      expect(detail.events.some(e => e.type === 'EXPIRED')).toBe(true);
    });
  });

  describe('versões', () => {
    it('nova versão copia a publicada; publicar substitui no mesmo link e preserva a anterior', async () => {
      const quote = await publishNew();
      await service.reject(quote.publicToken, { reason: 'Prazo' });

      const withDraft = await service.createVersion(quote.id);
      expect(withDraft).toMatchObject({ activeVersion: 1, draftVersion: 2, status: 'REJECTED' });
      await expect(service.createVersion(quote.id)).rejects.toMatchObject({ code: 'DRAFT_EXISTS' });

      const v2 = withDraft.versions[0];
      await service.updateDraft(quote.id, { ...draft(), deliveryTime: '5 dias úteis', items: v2.items.map(item => ({ ...item, unitPriceCents: 12_000 })) });
      const republished = await service.publish(quote.id);

      expect(republished).toMatchObject({ status: 'SENT', activeVersion: 2, draftVersion: null, publicToken: quote.publicToken, decidedAt: null });
      expect(republished.versions.map(v => [v.version, v.status])).toEqual([[2, 'PUBLISHED'], [1, 'SUPERSEDED']]);
      expect(republished.versions[1].totalCents).toBe(38_990); // versão 1 intacta
      expect(republished.events.some(e => e.type === 'REJECTED')).toBe(true); // decisão antiga continua no histórico

      const page = await service.getPublic(quote.publicToken);
      expect(page).toMatchObject({ version: 2, status: 'OPEN', deliveryTime: '5 dias úteis' });
      await service.accept(quote.publicToken, { name: 'Maria' });
      expect((await service.get(quote.id)).status).toBe('ACCEPTED');
    });

    it('descarta rascunho de nova versão e não permite descartar o primeiro rascunho', async () => {
      const first = await service.create(draft());
      await expect(service.discardDraft(first.id)).rejects.toMatchObject({ statusCode: 409 });

      const quote = await publishNew();
      await service.createVersion(quote.id);
      const discarded = await service.discardDraft(quote.id);
      expect(discarded.draftVersion).toBeNull();
      expect(discarded.events[0].type).toBe('VERSION_DISCARDED');
    });

    it('alterações no catálogo não mudam orçamentos existentes', async () => {
      const quote = await publishNew();
      repo.products.set(SACOLA, { id: SACOLA, name: 'Sacola NOVA', imageUrl: 'https://blob/outra.jpg', imagePathname: 'x' });
      repo.products.delete(CAIXA);
      const page = await service.getPublic(quote.publicToken);
      expect(page.items.map(i => i.name)).toEqual(['Sacola Sorriso', 'Caixa Kraft']);
      expect(page.items[0].imageUrl).toBe('https://blob/sacola-v1.jpg');
    });
  });

  describe('duplicar e excluir', () => {
    it('duplica com novo número em rascunho e registra nos dois históricos', async () => {
      const quote = await publishNew();
      const copy = await service.duplicate(quote.id);
      expect(copy).toMatchObject({ number: 2, status: 'DRAFT', publicToken: null, client: 'João da Silva', totalCents: 38_990 });
      expect(copy.events[0].description).toContain('cópia do orçamento 0001');
      expect((await service.get(quote.id)).events[0].description).toContain('0002');
    });

    it('exclui rascunho e orçamento publicado; o link público para de funcionar', async () => {
      const published = await publishNew();
      await service.delete(published.id);
      await expect(service.get(published.id)).rejects.toMatchObject({ statusCode: 404 });
      await expect(service.getPublic(published.publicToken)).rejects.toMatchObject({ statusCode: 404 });

      const draftOnly = await service.create(draft());
      await service.delete(draftOnly.id);
      await expect(service.get(draftOnly.id)).rejects.toMatchObject({ statusCode: 404 });
    });
  });
});
