import { randomBytes } from 'node:crypto';
import { AppError } from '../../../utils/app-error.ts';
import type { QuoteRepositoryInterface } from '../interfaces/quote-repository.interface.ts';
import type {
  PublicQuoteDTO,
  QuoteDetailDTO,
  QuoteEventData,
  QuoteEventRecord,
  QuoteItemRecord,
  QuoteRecord,
  QuoteStatus,
  QuoteSummaryDTO,
  QuoteVersionData,
  QuoteVersionDTO,
  QuoteVersionRecord,
} from '../interfaces/quote.interface.ts';
import { QuoteRepository } from '../repositories/quote.repository.ts';
import {
  acceptSchema,
  publicTokenSchema,
  quoteDraftSchema,
  quoteIdSchema,
  rejectSchema,
  viewSchema,
  type QuoteDraftInput,
  type QuoteItemInput,
} from '../schemas/quote.schema.ts';
import { calcItemTotal, calcQuoteTotals } from '../utils/quote-calc.ts';
import { addDaysIso, daysBetweenIso, formatQuoteNumber, isExpired, todayIso } from '../utils/quote-dates.ts';

/** Reaberturas da mesma aba dentro desta janela contam como uma visualização só. */
export const VIEW_WINDOW_MS = 30 * 60 * 1000;
const DECIDABLE: QuoteStatus[] = ['SENT', 'VIEWED'];

const notFound = () => new AppError('Orçamento não encontrado.', 404, 'NOT_FOUND');
const conflict = (message: string, code = 'CONFLICT') => new AppError(message, 409, code);
const brDate = (iso: string) => iso.split('-').reverse().join('/');
const iso = (date: Date | null) => (date ? date.toISOString() : null);

const draftOf = (quote: QuoteRecord) => quote.versions.find(version => version.status === 'DRAFT');
const publishedOf = (quote: QuoteRecord) => quote.versions.find(version => version.status === 'PUBLISHED');
const latestOf = (quote: QuoteRecord) => quote.versions[quote.versions.length - 1];

/* ---------- Mapeamento para os DTOs ---------- */

function toVersionDTO({ items, publishedAt, createdAt, updatedAt, ...version }: QuoteVersionRecord): QuoteVersionDTO {
  return {
    ...version,
    publishedAt: iso(publishedAt),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    items: items.map(({ imagePathname: _pathname, position: _position, ...item }) => item),
  };
}

function toSummary(quote: QuoteRecord): QuoteSummaryDTO {
  const published = publishedOf(quote);
  const draft = draftOf(quote);
  // O que o cliente vê manda na listagem; antes da primeira publicação, mostra o rascunho.
  const shown = published ?? draft ?? latestOf(quote);
  return {
    id: quote.id,
    number: quote.number,
    status: quote.status,
    client: shown.client,
    title: shown.title,
    totalCents: shown.totalCents,
    issueDate: shown.issueDate,
    validUntil: shown.validUntil,
    activeVersion: published?.version ?? null,
    draftVersion: draft?.version ?? null,
    publicToken: quote.publicToken,
    publishedAt: iso(quote.publishedAt),
    viewCount: quote.viewCount,
    firstViewedAt: iso(quote.firstViewedAt),
    lastViewedAt: iso(quote.lastViewedAt),
    decidedAt: iso(quote.decidedAt),
    createdAt: quote.createdAt.toISOString(),
    updatedAt: quote.updatedAt.toISOString(),
  };
}

function toDetail(quote: QuoteRecord, events: QuoteEventRecord[]): QuoteDetailDTO {
  return {
    ...toSummary(quote),
    decisionName: quote.decisionName,
    decisionReason: quote.decisionReason,
    versions: [...quote.versions].reverse().map(toVersionDTO),
    events: events.map(event => ({ ...event, createdAt: event.createdAt.toISOString() })),
  };
}

function publicStatus(status: QuoteStatus): PublicQuoteDTO['status'] {
  if (status === 'ACCEPTED' || status === 'REJECTED' || status === 'EXPIRED') return status;
  return 'OPEN';
}

function toPublic(quote: QuoteRecord, version: QuoteVersionRecord): PublicQuoteDTO {
  const status = publicStatus(quote.status);
  return {
    number: quote.number,
    version: version.version,
    status,
    client: version.client,
    title: version.title,
    description: version.description,
    issueDate: version.issueDate,
    validUntil: version.validUntil,
    deliveryTime: version.deliveryTime,
    paymentTerms: version.paymentTerms,
    notes: version.notes,
    discountType: version.discountType,
    discountValue: version.discountValue,
    subtotalCents: version.subtotalCents,
    itemsDiscountCents: version.itemsDiscountCents,
    discountCents: version.discountCents,
    totalCents: version.totalCents,
    publishedAt: iso(version.publishedAt),
    items: version.items.map(item => ({
      name: item.name,
      description: item.description,
      unitLabel: item.unitLabel,
      imageUrl: item.imageUrl,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      discountCents: item.discountCents,
      totalCents: item.totalCents,
    })),
    decision:
      (status === 'ACCEPTED' || status === 'REJECTED') && quote.decidedAt
        ? { at: quote.decidedAt.toISOString(), name: status === 'ACCEPTED' ? quote.decisionName : null }
        : null,
  };
}

/** Copia uma versão para outra (nova versão ou duplicação), mantendo o mesmo prazo de validade em dias. */
function copyVersion(source: QuoteVersionRecord, today: string): QuoteVersionData {
  const days = Math.max(daysBetweenIso(source.issueDate, source.validUntil), 0);
  return {
    client: source.client,
    title: source.title,
    description: source.description,
    issueDate: today,
    validUntil: addDaysIso(today, days),
    deliveryTime: source.deliveryTime,
    paymentTerms: source.paymentTerms,
    notes: source.notes,
    discountType: source.discountType,
    discountValue: source.discountValue,
    subtotalCents: source.subtotalCents,
    itemsDiscountCents: source.itemsDiscountCents,
    discountCents: source.discountCents,
    totalCents: source.totalCents,
    items: source.items.map(({ id: _id, ...item }) => item),
  };
}

export class QuoteService {
  constructor(
    private quoteRepository: QuoteRepositoryInterface = new QuoteRepository(),
    private clock: () => Date = () => new Date(),
    // 24 bytes aleatórios = 192 bits: impossível de adivinhar ou percorrer.
    private generateToken: () => string = () => randomBytes(24).toString('base64url'),
  ) {}

  /* ---------- Administração ---------- */

  async list() {
    await this.refreshExpired();
    return (await this.quoteRepository.findAll()).map(toSummary);
  }

  async get(id: unknown) {
    const quoteId = quoteIdSchema.parse(id);
    await this.refreshExpired();
    return this.detail(quoteId);
  }

  async create(input: unknown) {
    const data = quoteDraftSchema.parse(input);
    const { items, added } = await this.buildItems(data.items, []);
    const quote = await this.quoteRepository.create(this.buildVersion(data, items), [
      { type: 'CREATED', version: 1, description: `Orçamento criado para ${data.client}.` },
      ...added.map(name => ({ type: 'ITEM_ADDED' as const, version: 1, description: `Produto adicionado: ${name}.` })),
    ]);
    return this.detail(quote.id);
  }

  async updateDraft(id: unknown, input: unknown) {
    const quote = await this.findOrFail(id);
    const draft = draftOf(quote);
    if (!draft) throw conflict('Este orçamento não tem rascunho em edição. Crie uma nova versão para alterar.', 'NO_DRAFT');

    const data = quoteDraftSchema.parse(input);
    const { items, added } = await this.buildItems(data.items, draft.items);
    const keptIds = new Set(data.items.flatMap(item => (item.id ? [item.id] : [])));
    const removed = draft.items.filter(item => !keptIds.has(item.id));

    const events: QuoteEventData[] = [
      { type: 'UPDATED', version: draft.version, description: `Rascunho da versão ${draft.version} atualizado.` },
      ...added.map(name => ({ type: 'ITEM_ADDED' as const, version: draft.version, description: `Produto adicionado: ${name}.` })),
      ...removed.map(item => ({ type: 'ITEM_REMOVED' as const, version: draft.version, description: `Produto removido: ${item.name}.` })),
    ];

    const saved = await this.quoteRepository.saveDraft(quote.id, draft.id, this.buildVersion(data, items), events);
    if (!saved) throw conflict('Este rascunho acabou de ser publicado. Recarregue a página.', 'NO_DRAFT');
    return this.detail(quote.id);
  }

  async publish(id: unknown) {
    const quote = await this.findOrFail(id);
    const draft = draftOf(quote);
    if (!draft) throw conflict('Não há rascunho para publicar.', 'NO_DRAFT');

    if (!draft.client.trim()) throw new AppError('Informe o cliente antes de publicar.', 400, 'VALIDATION_ERROR');
    if (!draft.title.trim()) throw new AppError('Informe o título do orçamento antes de publicar.', 400, 'VALIDATION_ERROR');
    if (draft.items.length === 0) throw new AppError('Adicione pelo menos um produto antes de publicar.', 400, 'VALIDATION_ERROR');
    if (isExpired(draft.validUntil, this.today())) {
      throw new AppError('A data de validade já passou. Ajuste a validade antes de publicar.', 400, 'VALIDATION_ERROR');
    }

    const previous = publishedOf(quote);
    const event: QuoteEventData = previous
      ? {
          type: 'VERSION_PUBLISHED',
          version: draft.version,
          description: `Versão ${draft.version} publicada no mesmo link. A versão ${previous.version} foi substituída e continua no histórico.`,
        }
      : { type: 'PUBLISHED', version: draft.version, description: 'Orçamento publicado e link público gerado.' };

    const published = await this.quoteRepository.publish({
      quoteId: quote.id,
      versionId: draft.id,
      token: quote.publicToken ?? this.generateToken(),
      now: this.clock(),
      events: [event],
    });
    if (!published) throw conflict('Este rascunho já foi publicado. Recarregue a página.', 'NO_DRAFT');
    return this.detail(quote.id);
  }

  /** Abre a versão N+1 (cópia da versão publicada) para editar sem mexer no que o cliente já recebeu. */
  async createVersion(id: unknown) {
    const quote = await this.findOrFail(id);
    const draft = draftOf(quote);
    if (draft) throw conflict(`Já existe um rascunho em edição (versão ${draft.version}).`, 'DRAFT_EXISTS');

    const source = publishedOf(quote);
    if (!source) throw conflict('Publique o orçamento antes de criar uma nova versão.');

    const version = latestOf(quote).version + 1;
    await this.quoteRepository.createVersion(quote.id, version, copyVersion(source, this.today()), [
      { type: 'VERSION_CREATED', version, description: `Versão ${version} criada a partir da versão ${source.version} para edição.` },
    ]);
    return this.detail(quote.id);
  }

  async discardDraft(id: unknown) {
    const quote = await this.findOrFail(id);
    const draft = draftOf(quote);
    if (!draft) throw conflict('Não há rascunho para descartar.', 'NO_DRAFT');
    if (!publishedOf(quote)) throw conflict('Este orçamento ainda não foi publicado: para descartar, exclua o orçamento.');

    const deleted = await this.quoteRepository.deleteDraftVersion(quote.id, draft.id, [
      { type: 'VERSION_DISCARDED', version: draft.version, description: `Rascunho da versão ${draft.version} descartado.` },
    ]);
    if (!deleted) throw conflict('Este rascunho já foi publicado. Recarregue a página.', 'NO_DRAFT');
    return this.detail(quote.id);
  }

  /** Novo orçamento (novo número, versão 1 em rascunho) com os dados da versão mais recente. */
  async duplicate(id: unknown) {
    const quote = await this.findOrFail(id);
    const source = latestOf(quote);
    const copy = await this.quoteRepository.create(copyVersion(source, this.today()), [
      { type: 'CREATED', version: 1, description: `Orçamento criado como cópia do orçamento ${formatQuoteNumber(quote.number)}.` },
    ]);
    await this.quoteRepository.addEvents(quote.id, [
      { type: 'DUPLICATED', version: source.version, description: `Duplicado como orçamento ${formatQuoteNumber(copy.number)}.` },
    ]);
    return this.detail(copy.id);
  }

  async delete(id: unknown) {
    const quote = await this.findOrFail(id);
    if (quote.publicToken || quote.versions.some(version => version.status !== 'DRAFT')) {
      throw conflict('Orçamentos já publicados não podem ser excluídos, para preservar o histórico.', 'QUOTE_PUBLISHED');
    }
    await this.quoteRepository.delete(quote.id);
  }

  /* ---------- Link público (sem login) ---------- */

  async getPublic(token: unknown) {
    await this.refreshExpired();
    const { quote, version } = await this.findPublic(token);
    return toPublic(quote, version);
  }

  /** Conta a abertura da página (não de imagens/arquivos). A mesma aba só conta de novo após 30 minutos. */
  async registerView(token: unknown, input: unknown) {
    const { visitId } = viewSchema.parse(input);
    const { quote, version } = await this.findPublic(token);
    const now = this.clock();
    const counted = await this.quoteRepository.registerView({
      quoteId: quote.id,
      visitId,
      now,
      since: new Date(now.getTime() - VIEW_WINDOW_MS),
      version: version.version,
    });
    return { counted };
  }

  async accept(token: unknown, input: unknown) {
    const { name } = acceptSchema.parse(input);
    return this.decide(token, 'ACCEPTED', name, null);
  }

  async reject(token: unknown, input: unknown) {
    const { reason } = rejectSchema.parse(input);
    return this.decide(token, 'REJECTED', null, reason || null);
  }

  /* ---------- Auxiliares ---------- */

  private today() {
    return todayIso(this.clock());
  }

  private async refreshExpired() {
    await this.quoteRepository.expireOverdue(this.today());
  }

  private async findOrFail(id: unknown) {
    const quote = await this.quoteRepository.findById(quoteIdSchema.parse(id));
    if (!quote) throw notFound();
    return quote;
  }

  private async detail(quoteId: string) {
    const quote = await this.quoteRepository.findById(quoteId);
    if (!quote) throw notFound();
    return toDetail(quote, await this.quoteRepository.findEvents(quoteId));
  }

  /** Token inválido, inexistente ou sem versão publicada: sempre o mesmo 404 (não revela nada). */
  private async findPublic(token: unknown) {
    const parsed = publicTokenSchema.safeParse(token);
    if (!parsed.success) throw notFound();
    const quote = await this.quoteRepository.findByToken(parsed.data);
    const version = quote && publishedOf(quote);
    if (!quote || !version) throw notFound();
    return { quote, version };
  }

  private assertOpen(quote: QuoteRecord, version: QuoteVersionRecord, status: 'ACCEPTED' | 'REJECTED') {
    if (quote.status === 'ACCEPTED' || quote.status === 'REJECTED') {
      throw conflict('Este orçamento já foi respondido.', 'ALREADY_DECIDED');
    }
    if (quote.status === 'EXPIRED' || isExpired(version.validUntil, this.today())) {
      const action = status === 'ACCEPTED' ? 'aceito' : 'respondido';
      throw conflict(
        `Este orçamento venceu em ${brDate(version.validUntil)} e não pode mais ser ${action}. Fale com a loja para receber uma versão atualizada.`,
        'QUOTE_EXPIRED',
      );
    }
  }

  private async decide(token: unknown, status: 'ACCEPTED' | 'REJECTED', name: string | null, reason: string | null) {
    await this.refreshExpired();
    const { quote, version } = await this.findPublic(token);
    this.assertOpen(quote, version, status);

    const description =
      status === 'ACCEPTED'
        ? `Orçamento aceito pelo cliente (responsável: ${name}).`
        : `Orçamento recusado pelo cliente.${reason ? ` Motivo: ${reason}` : ''}`;

    const decided = await this.quoteRepository.decide({
      quoteId: quote.id,
      allowed: DECIDABLE,
      status,
      now: this.clock(),
      name,
      reason,
      event: { type: status, version: version.version, description },
    });

    if (!decided) {
      // Outra resposta chegou no mesmo instante: devolve o motivo atualizado.
      const current = await this.findPublic(token);
      this.assertOpen(current.quote, current.version, status);
      throw conflict('Não foi possível registrar a resposta. Recarregue a página.');
    }

    return this.getPublic(token);
  }

  /**
   * Monta os itens com o snapshot: itens que já estavam no rascunho mantêm produto e foto de origem;
   * itens novos copiam nome e foto do produto do catálogo agora. Preços e descontos vêm do administrador
   * e são validados/calculados aqui.
   */
  private async buildItems(inputs: QuoteItemInput[], existing: QuoteItemRecord[]) {
    const byId = new Map(existing.map(item => [item.id, item]));
    const isKept = (input: QuoteItemInput) => Boolean(input.id && byId.has(input.id));

    const productIds = [...new Set(inputs.filter(input => !isKept(input)).map(input => input.productId).filter(Boolean))] as string[];
    if (inputs.some(input => !isKept(input) && !input.productId)) {
      throw new AppError('Item inválido: escolha um produto do catálogo.', 400, 'VALIDATION_ERROR');
    }
    const products = new Map((await this.quoteRepository.findProductSnapshots(productIds)).map(product => [product.id, product]));

    const added: string[] = [];
    const items = inputs.map((input, position): Omit<QuoteItemRecord, 'id'> => {
      const kept = input.id ? byId.get(input.id) : undefined;
      let origin: Pick<QuoteItemRecord, 'productId' | 'imageUrl' | 'imagePathname'>;

      if (kept) {
        origin = { productId: kept.productId, imageUrl: kept.imageUrl, imagePathname: kept.imagePathname };
      } else {
        const product = products.get(input.productId!);
        if (!product) throw new AppError(`O produto "${input.name}" não existe mais no catálogo.`, 400, 'VALIDATION_ERROR');
        origin = { productId: product.id, imageUrl: product.imageUrl, imagePathname: product.imagePathname };
        added.push(input.name);
      }

      const { totalCents } = calcItemTotal(input);
      return {
        ...origin,
        position,
        name: input.name,
        description: input.description,
        unitLabel: input.unitLabel,
        quantity: input.quantity,
        unitPriceCents: input.unitPriceCents,
        discountCents: input.discountCents,
        totalCents,
      };
    });

    return { items, added };
  }

  private buildVersion(data: QuoteDraftInput, items: Omit<QuoteItemRecord, 'id'>[]): QuoteVersionData {
    const totals = calcQuoteTotals(items, data.discountType, data.discountValue);
    return {
      client: data.client,
      title: data.title,
      description: data.description,
      issueDate: data.issueDate,
      validUntil: data.validUntil,
      deliveryTime: data.deliveryTime,
      paymentTerms: data.paymentTerms,
      notes: data.notes,
      discountType: data.discountType,
      discountValue: data.discountValue,
      ...totals,
      items,
    };
  }
}
