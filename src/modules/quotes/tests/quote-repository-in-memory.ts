import { randomUUID } from 'node:crypto';
import type { QuoteRepositoryInterface } from '../interfaces/quote-repository.interface.ts';
import type {
  ProductSnapshot,
  QuoteEventData,
  QuoteEventRecord,
  QuoteRecord,
  QuoteStatus,
  QuoteVersionData,
  QuoteVersionRecord,
} from '../interfaces/quote.interface.ts';

/** Repositório em memória com as mesmas regras de atomicidade do Prisma (para testes do serviço). */
export class QuoteRepositoryInMemory implements QuoteRepositoryInterface {
  quotes: QuoteRecord[] = [];
  events: (QuoteEventRecord & { quoteId: string })[] = [];
  views: { quoteId: string; visitId: string; createdAt: Date }[] = [];
  products = new Map<string, ProductSnapshot>();
  private nextNumber = 1;

  private clone<T>(value: T): T {
    return structuredClone(value);
  }

  private version(version: number, status: QuoteVersionRecord['status'], data: QuoteVersionData): QuoteVersionRecord {
    const now = new Date();
    return {
      ...data,
      id: randomUUID(),
      version,
      status,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
      items: data.items.map(item => ({ ...item, id: randomUUID() })),
    };
  }

  private log(quoteId: string, events: QuoteEventData[], createdAt = new Date()) {
    this.events.push(...events.map(event => ({ ...event, id: randomUUID(), quoteId, createdAt })));
  }

  async findAll() {
    return this.clone([...this.quotes].reverse()).map(quote => ({ ...quote, versions: quote.versions.map(v => ({ ...v, items: [] })) }));
  }

  async findById(id: string) {
    const quote = this.quotes.find(q => q.id === id);
    return quote ? this.clone(quote) : null;
  }

  async findByToken(token: string) {
    const quote = this.quotes.find(q => q.publicToken === token);
    return quote ? this.clone(quote) : null;
  }

  async findEvents(quoteId: string) {
    return this.events
      .filter(event => event.quoteId === quoteId)
      .reverse()
      .map(({ quoteId: _quoteId, ...event }) => event);
  }

  async findProductSnapshots(ids: string[]) {
    return ids.flatMap(id => (this.products.has(id) ? [this.products.get(id)!] : []));
  }

  async create(data: QuoteVersionData, events: QuoteEventData[]) {
    const now = new Date();
    const quote: QuoteRecord = {
      id: randomUUID(),
      number: this.nextNumber++,
      status: 'DRAFT',
      publicToken: null,
      publishedAt: null,
      viewCount: 0,
      firstViewedAt: null,
      lastViewedAt: null,
      decidedAt: null,
      decisionName: null,
      decisionReason: null,
      createdAt: now,
      updatedAt: now,
      versions: [this.version(1, 'DRAFT', data)],
    };
    this.quotes.push(quote);
    this.log(quote.id, events);
    return this.clone(quote);
  }

  async saveDraft(quoteId: string, versionId: string, data: QuoteVersionData, events: QuoteEventData[]) {
    const quote = this.quotes.find(q => q.id === quoteId)!;
    const index = quote.versions.findIndex(v => v.id === versionId && v.status === 'DRAFT');
    if (index < 0) return false;
    const previous = quote.versions[index];
    quote.versions[index] = { ...this.version(previous.version, 'DRAFT', data), id: previous.id, createdAt: previous.createdAt };
    this.log(quoteId, events);
    return true;
  }

  async createVersion(quoteId: string, version: number, data: QuoteVersionData, events: QuoteEventData[]) {
    const quote = this.quotes.find(q => q.id === quoteId)!;
    if (quote.versions.some(v => v.version === version)) throw new Error('versão duplicada');
    quote.versions.push(this.version(version, 'DRAFT', data));
    this.log(quoteId, events);
  }

  async deleteDraftVersion(quoteId: string, versionId: string, events: QuoteEventData[]) {
    const quote = this.quotes.find(q => q.id === quoteId)!;
    const before = quote.versions.length;
    quote.versions = quote.versions.filter(v => !(v.id === versionId && v.status === 'DRAFT'));
    if (quote.versions.length === before) return false;
    this.log(quoteId, events);
    return true;
  }

  async delete(quoteId: string) {
    this.quotes = this.quotes.filter(q => q.id !== quoteId);
    this.events = this.events.filter(e => e.quoteId !== quoteId);
  }

  async addEvents(quoteId: string, events: QuoteEventData[]) {
    this.log(quoteId, events);
  }

  async publish({ quoteId, versionId, token, now, events }: { quoteId: string; versionId: string; token: string; now: Date; events: QuoteEventData[] }) {
    const quote = this.quotes.find(q => q.id === quoteId);
    const draft = quote?.versions.find(v => v.id === versionId && v.status === 'DRAFT');
    if (!quote || !draft) return false;
    quote.versions.forEach(v => {
      if (v.status === 'PUBLISHED') v.status = 'SUPERSEDED';
    });
    draft.status = 'PUBLISHED';
    draft.publishedAt = now;
    Object.assign(quote, { status: 'SENT', publicToken: quote.publicToken ?? token, publishedAt: now, decidedAt: null, decisionName: null, decisionReason: null });
    this.log(quoteId, events, now);
    return true;
  }

  async registerView({ quoteId, visitId, now, since, version }: { quoteId: string; visitId: string; now: Date; since: Date; version: number }) {
    const quote = this.quotes.find(q => q.id === quoteId);
    if (!quote || quote.status === 'DRAFT') return false;
    const from = quote.publishedAt && quote.publishedAt > since ? quote.publishedAt : since;
    if (this.views.some(v => v.quoteId === quoteId && v.visitId === visitId && v.createdAt >= from)) return false;
    this.views.push({ quoteId, visitId, createdAt: now });
    quote.viewCount++;
    quote.firstViewedAt ??= now;
    quote.lastViewedAt = now;
    if (quote.status === 'SENT') quote.status = 'VIEWED';
    this.log(quoteId, [{ type: 'VIEWED', version, description: `Link acessado (${quote.viewCount}ª visualização).` }], now);
    return true;
  }

  async decide(input: {
    quoteId: string;
    allowed: QuoteStatus[];
    status: 'ACCEPTED' | 'REJECTED';
    now: Date;
    name: string | null;
    reason: string | null;
    event: QuoteEventData;
  }) {
    const quote = this.quotes.find(q => q.id === input.quoteId);
    if (!quote || !input.allowed.includes(quote.status)) return false;
    Object.assign(quote, { status: input.status, decidedAt: input.now, decisionName: input.name, decisionReason: input.reason });
    this.log(input.quoteId, [input.event], input.now);
    return true;
  }

  async expireOverdue(today: string) {
    let count = 0;
    for (const quote of this.quotes) {
      const published = quote.versions.find(v => v.status === 'PUBLISHED');
      if ((quote.status === 'SENT' || quote.status === 'VIEWED') && published && published.validUntil < today) {
        quote.status = 'EXPIRED';
        this.log(quote.id, [{ type: 'EXPIRED', version: published.version, description: 'Validade encerrada.' }]);
        count++;
      }
    }
    return count;
  }
}
