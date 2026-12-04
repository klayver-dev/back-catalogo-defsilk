import type { DiscountType } from '../utils/quote-calc.ts';

export type QuoteStatus = 'DRAFT' | 'SENT' | 'VIEWED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
export type QuoteVersionStatus = 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED';
export type QuoteEventType =
  | 'CREATED'
  | 'UPDATED'
  | 'ITEM_ADDED'
  | 'ITEM_REMOVED'
  | 'PUBLISHED'
  | 'VIEWED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'VERSION_CREATED'
  | 'VERSION_PUBLISHED'
  | 'VERSION_DISCARDED'
  | 'DUPLICATED';

/* ---------- Registros (como o repositório devolve) ---------- */

export type QuoteItemRecord = {
  id: string;
  productId: string | null;
  position: number;
  name: string;
  description: string;
  unitLabel: string;
  imageUrl: string | null;
  imagePathname: string | null;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
};

export type QuoteVersionData = {
  client: string;
  title: string;
  description: string;
  /** YYYY-MM-DD */
  issueDate: string;
  /** YYYY-MM-DD */
  validUntil: string;
  deliveryTime: string;
  paymentTerms: string;
  notes: string;
  discountType: DiscountType;
  discountValue: number;
  subtotalCents: number;
  itemsDiscountCents: number;
  discountCents: number;
  totalCents: number;
  items: Omit<QuoteItemRecord, 'id'>[];
};

export type QuoteVersionRecord = Omit<QuoteVersionData, 'items'> & {
  id: string;
  version: number;
  status: QuoteVersionStatus;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: QuoteItemRecord[];
};

export type QuoteRecord = {
  id: string;
  number: number;
  status: QuoteStatus;
  publicToken: string | null;
  publishedAt: Date | null;
  viewCount: number;
  firstViewedAt: Date | null;
  lastViewedAt: Date | null;
  decidedAt: Date | null;
  decisionName: string | null;
  decisionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Em ordem crescente de versão. */
  versions: QuoteVersionRecord[];
};

export type QuoteEventData = { type: QuoteEventType; description: string; version: number | null };
export type QuoteEventRecord = QuoteEventData & { id: string; createdAt: Date };

/** Dados do produto copiados para o orçamento quando ele é adicionado. */
export type ProductSnapshot = {
  id: string;
  name: string;
  imageUrl: string | null;
  imagePathname: string | null;
};

/* ---------- DTOs (contrato com o frontend) ---------- */

export type QuoteItemDTO = Omit<QuoteItemRecord, 'imagePathname' | 'position'>;

export type QuoteVersionDTO = Omit<QuoteVersionRecord, 'items' | 'publishedAt' | 'createdAt' | 'updatedAt'> & {
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: QuoteItemDTO[];
};

export type QuoteSummaryDTO = {
  id: string;
  number: number;
  status: QuoteStatus;
  client: string;
  title: string;
  totalCents: number;
  issueDate: string;
  validUntil: string;
  /** Versão no link público (null = nunca publicado). */
  activeVersion: number | null;
  /** Versão em edição (null = nenhum rascunho aberto). */
  draftVersion: number | null;
  publicToken: string | null;
  publishedAt: string | null;
  viewCount: number;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type QuoteDetailDTO = QuoteSummaryDTO & {
  decisionName: string | null;
  decisionReason: string | null;
  /** Da mais nova para a mais antiga. */
  versions: QuoteVersionDTO[];
  /** Linha do tempo, da mais recente para a mais antiga. */
  events: { id: string; type: QuoteEventType; description: string; version: number | null; createdAt: string }[];
};

/** O que o cliente vê pelo link: sem ids, token, contagens ou dados administrativos. */
export type PublicQuoteDTO = {
  number: number;
  version: number;
  status: 'OPEN' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
  client: string;
  title: string;
  description: string;
  issueDate: string;
  validUntil: string;
  deliveryTime: string;
  paymentTerms: string;
  notes: string;
  discountType: DiscountType;
  discountValue: number;
  subtotalCents: number;
  itemsDiscountCents: number;
  discountCents: number;
  totalCents: number;
  publishedAt: string | null;
  items: Omit<QuoteItemDTO, 'id' | 'productId'>[];
  decision: { at: string; name: string | null } | null;
};
