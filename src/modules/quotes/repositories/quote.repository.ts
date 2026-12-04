import type { Prisma } from '../../../../generated/prisma/client.ts';
import { prisma } from '../../../config/prisma.ts';
import type { QuoteRepositoryInterface } from '../interfaces/quote-repository.interface.ts';
import type {
  QuoteEventData,
  QuoteItemRecord,
  QuoteRecord,
  QuoteStatus,
  QuoteVersionData,
  QuoteVersionRecord,
} from '../interfaces/quote.interface.ts';
import { dateToIso, isoToDate } from '../utils/quote-dates.ts';

type Tx = Prisma.TransactionClient;

const withItems = { versions: { orderBy: { version: 'asc' }, include: { items: { orderBy: { position: 'asc' } } } } } as const;

type VersionRow = Prisma.QuoteVersionGetPayload<{ include: { items: true } }> | Prisma.QuoteVersionGetPayload<object>;
type QuoteRow = Prisma.QuoteGetPayload<object> & { versions: VersionRow[] };

function toItem(row: Prisma.QuoteItemGetPayload<object>): QuoteItemRecord {
  return {
    id: row.id,
    productId: row.productId,
    position: row.position,
    name: row.name,
    description: row.description,
    unitLabel: row.unitLabel,
    imageUrl: row.imageUrl,
    imagePathname: row.imagePathname,
    quantity: row.quantity,
    unitPriceCents: row.unitPriceCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
  };
}

function toVersion(row: VersionRow): QuoteVersionRecord {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    client: row.client,
    title: row.title,
    description: row.description,
    issueDate: dateToIso(row.issueDate),
    validUntil: dateToIso(row.validUntil),
    deliveryTime: row.deliveryTime,
    paymentTerms: row.paymentTerms,
    notes: row.notes,
    discountType: row.discountType,
    discountValue: row.discountValue,
    subtotalCents: row.subtotalCents,
    itemsDiscountCents: row.itemsDiscountCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items: 'items' in row ? row.items.map(toItem) : [],
  };
}

function toQuote(row: QuoteRow): QuoteRecord {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    publicToken: row.publicToken,
    publishedAt: row.publishedAt,
    viewCount: row.viewCount,
    firstViewedAt: row.firstViewedAt,
    lastViewedAt: row.lastViewedAt,
    decidedAt: row.decidedAt,
    decisionName: row.decisionName,
    decisionReason: row.decisionReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    versions: row.versions.map(toVersion),
  };
}

/** Campos da versão (sem itens) no formato do Prisma. */
function versionFields({ items: _items, issueDate, validUntil, ...data }: QuoteVersionData) {
  return { ...data, issueDate: isoToDate(issueDate), validUntil: isoToDate(validUntil) };
}

const eventRows = (quoteId: string, events: QuoteEventData[]) => events.map(event => ({ ...event, quoteId }));

/** Trava o registro do orçamento até o fim da transação (decisões e visitas simultâneas ficam em fila). */
async function lockQuote(tx: Tx, quoteId: string) {
  const rows = await tx.$queryRaw<
    { status: QuoteStatus; publicToken: string | null; publishedAt: Date | null; firstViewedAt: Date | null; viewCount: number }[]
  >`
    SELECT "status", "publicToken", "publishedAt", "firstViewedAt", "viewCount" FROM "quotes" WHERE "id" = ${quoteId}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

export class QuoteRepository implements QuoteRepositoryInterface {
  async findAll() {
    const rows = await prisma.quote.findMany({ orderBy: { createdAt: 'desc' }, include: { versions: { orderBy: { version: 'asc' } } } });
    return rows.map(toQuote);
  }

  async findById(id: string) {
    const row = await prisma.quote.findUnique({ where: { id }, include: withItems });
    return row ? toQuote(row) : null;
  }

  async findByToken(token: string) {
    const row = await prisma.quote.findUnique({ where: { publicToken: token }, include: withItems });
    return row ? toQuote(row) : null;
  }

  async findEvents(quoteId: string) {
    const rows = await prisma.quoteEvent.findMany({ where: { quoteId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
    return rows.map(({ quoteId: _quoteId, ...event }) => event);
  }

  async findProductSnapshots(ids: string[]) {
    if (ids.length === 0) return [];
    const rows = await prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, pathname: true } } },
    });
    return rows.map(row => ({ id: row.id, name: row.name, imageUrl: row.images[0]?.url ?? null, imagePathname: row.images[0]?.pathname ?? null }));
  }

  async create(data: QuoteVersionData, events: QuoteEventData[]) {
    const row = await prisma.quote.create({
      data: {
        versions: { create: { version: 1, status: 'DRAFT', ...versionFields(data), items: { createMany: { data: data.items } } } },
        events: { createMany: { data: events } },
      },
      include: withItems,
    });
    return toQuote(row);
  }

  async saveDraft(quoteId: string, versionId: string, data: QuoteVersionData, events: QuoteEventData[]) {
    return prisma.$transaction(async tx => {
      const updated = await tx.quoteVersion.updateMany({ where: { id: versionId, quoteId, status: 'DRAFT' }, data: versionFields(data) });
      if (updated.count === 0) return false;

      await tx.quoteItem.deleteMany({ where: { versionId } });
      await tx.quoteItem.createMany({ data: data.items.map(item => ({ ...item, versionId })) });
      await tx.quoteEvent.createMany({ data: eventRows(quoteId, events) });
      await tx.quote.update({ where: { id: quoteId }, data: { updatedAt: new Date() } });
      return true;
    });
  }

  async createVersion(quoteId: string, version: number, data: QuoteVersionData, events: QuoteEventData[]) {
    await prisma.$transaction(async tx => {
      await tx.quoteVersion.create({
        data: { quoteId, version, status: 'DRAFT', ...versionFields(data), items: { createMany: { data: data.items } } },
      });
      await tx.quoteEvent.createMany({ data: eventRows(quoteId, events) });
      await tx.quote.update({ where: { id: quoteId }, data: { updatedAt: new Date() } });
    });
  }

  async deleteDraftVersion(quoteId: string, versionId: string, events: QuoteEventData[]) {
    return prisma.$transaction(async tx => {
      const deleted = await tx.quoteVersion.deleteMany({ where: { id: versionId, quoteId, status: 'DRAFT' } });
      if (deleted.count === 0) return false;
      await tx.quoteEvent.createMany({ data: eventRows(quoteId, events) });
      return true;
    });
  }

  async delete(quoteId: string) {
    await prisma.quote.delete({ where: { id: quoteId } });
  }

  async addEvents(quoteId: string, events: QuoteEventData[]) {
    await prisma.quoteEvent.createMany({ data: eventRows(quoteId, events) });
  }

  async publish({ quoteId, versionId, token, now, events }: { quoteId: string; versionId: string; token: string; now: Date; events: QuoteEventData[] }) {
    return prisma.$transaction(async tx => {
      const current = await lockQuote(tx, quoteId);
      if (!current) return false;

      // Primeiro confirma que o rascunho ainda é rascunho; só então substitui a versão ativa.
      const published = await tx.quoteVersion.updateMany({
        where: { id: versionId, quoteId, status: 'DRAFT' },
        data: { status: 'PUBLISHED', publishedAt: now },
      });
      if (published.count === 0) return false;

      await tx.quoteVersion.updateMany({ where: { quoteId, status: 'PUBLISHED', id: { not: versionId } }, data: { status: 'SUPERSEDED' } });
      await tx.quote.update({
        where: { id: quoteId },
        data: {
          status: 'SENT',
          publicToken: current.publicToken ?? token,
          publishedAt: now,
          decidedAt: null,
          decisionName: null,
          decisionReason: null,
        },
      });
      await tx.quoteEvent.createMany({ data: eventRows(quoteId, events) });
      return true;
    });
  }

  async registerView({ quoteId, visitId, now, since, version }: { quoteId: string; visitId: string; now: Date; since: Date; version: number }) {
    return prisma.$transaction(async tx => {
      const current = await lockQuote(tx, quoteId);
      if (!current || current.status === 'DRAFT') return false;

      // A janela de repetição não atravessa uma publicação: a primeira abertura de uma versão nova sempre conta.
      const from = current.publishedAt && current.publishedAt > since ? current.publishedAt : since;
      const recent = await tx.quoteView.findFirst({ where: { quoteId, visitId, createdAt: { gte: from } }, select: { id: true } });
      if (recent) return false;

      const count = current.viewCount + 1;
      await tx.quoteView.create({ data: { quoteId, visitId, createdAt: now } });
      await tx.quote.update({
        where: { id: quoteId },
        data: {
          viewCount: { increment: 1 },
          firstViewedAt: current.firstViewedAt ?? now,
          lastViewedAt: now,
          // A primeira abertura muda ENVIADO → VISUALIZADO; depois disso só conta (não mexe na decisão).
          ...(current.status === 'SENT' ? { status: 'VIEWED' as const } : {}),
        },
      });
      await tx.quoteEvent.create({
        data: {
          quoteId,
          version,
          type: 'VIEWED',
          description: count === 1 ? 'Link acessado pela primeira vez pelo cliente.' : `Link acessado pelo cliente (${count}ª visualização).`,
          createdAt: now,
        },
      });
      return true;
    });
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
    return prisma.$transaction(async tx => {
      const current = await lockQuote(tx, input.quoteId);
      if (!current || !input.allowed.includes(current.status)) return false;

      await tx.quote.update({
        where: { id: input.quoteId },
        data: { status: input.status, decidedAt: input.now, decisionName: input.name, decisionReason: input.reason },
      });
      await tx.quoteEvent.create({ data: { ...input.event, quoteId: input.quoteId, createdAt: input.now } });
      return true;
    });
  }

  async expireOverdue(today: string) {
    const overdue = await prisma.quote.findMany({
      where: { status: { in: ['SENT', 'VIEWED'] }, versions: { some: { status: 'PUBLISHED', validUntil: { lt: isoToDate(today) } } } },
      select: { id: true, versions: { where: { status: 'PUBLISHED' }, select: { version: true, validUntil: true } } },
    });
    if (overdue.length === 0) return 0;

    return prisma.$transaction(async tx => {
      let count = 0;
      for (const quote of overdue) {
        const updated = await tx.quote.updateMany({ where: { id: quote.id, status: { in: ['SENT', 'VIEWED'] } }, data: { status: 'EXPIRED' } });
        if (updated.count === 0) continue;
        const version = quote.versions[0];
        await tx.quoteEvent.create({
          data: {
            quoteId: quote.id,
            version: version?.version ?? null,
            type: 'EXPIRED',
            description: `Validade encerrada em ${version ? dateToIso(version.validUntil).split('-').reverse().join('/') : '-'} sem resposta do cliente.`,
          },
        });
        count++;
      }
      return count;
    });
  }
}
