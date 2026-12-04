import type {
  ProductSnapshot,
  QuoteEventData,
  QuoteEventRecord,
  QuoteRecord,
  QuoteStatus,
  QuoteVersionData,
} from './quote.interface.ts';

/**
 * Persistência dos orçamentos. Cada método de escrita é atômico (uma transação),
 * inclusive os eventos da linha do tempo que acompanham a mudança.
 */
export interface QuoteRepositoryInterface {
  /** Todos os orçamentos com as versões (sem os itens), mais novos primeiro. */
  findAll(): Promise<QuoteRecord[]>;
  findById(id: string): Promise<QuoteRecord | null>;
  findByToken(token: string): Promise<QuoteRecord | null>;
  findEvents(quoteId: string): Promise<QuoteEventRecord[]>;
  /** Nome e foto principal dos produtos, para o snapshot dos itens novos. */
  findProductSnapshots(ids: string[]): Promise<ProductSnapshot[]>;

  create(data: QuoteVersionData, events: QuoteEventData[]): Promise<QuoteRecord>;
  /** Sobrescreve dados e itens de uma versão em rascunho (falha se ela não for mais rascunho). */
  saveDraft(quoteId: string, versionId: string, data: QuoteVersionData, events: QuoteEventData[]): Promise<boolean>;
  createVersion(quoteId: string, version: number, data: QuoteVersionData, events: QuoteEventData[]): Promise<void>;
  deleteDraftVersion(quoteId: string, versionId: string, events: QuoteEventData[]): Promise<boolean>;
  delete(quoteId: string): Promise<void>;
  addEvents(quoteId: string, events: QuoteEventData[]): Promise<void>;

  /**
   * Publica o rascunho: ele vira a versão ativa, a anterior (se houver) fica substituída,
   * o orçamento volta para ENVIADO e a decisão anterior é limpa. Falha se o rascunho já foi publicado.
   */
  publish(input: { quoteId: string; versionId: string; token: string; now: Date; events: QuoteEventData[] }): Promise<boolean>;

  /** Registra a abertura do link, a menos que a mesma visita já tenha sido contada depois de `since`. */
  registerView(input: { quoteId: string; visitId: string; now: Date; since: Date; version: number }): Promise<boolean>;

  /** Grava a decisão do cliente se o status ainda for um dos permitidos (verificado com o registro travado). */
  decide(input: {
    quoteId: string;
    allowed: QuoteStatus[];
    status: 'ACCEPTED' | 'REJECTED';
    now: Date;
    name: string | null;
    reason: string | null;
    event: QuoteEventData;
  }): Promise<boolean>;

  /** Marca como EXPIRADO quem estava ENVIADO/VISUALIZADO com a validade antes de `today`. */
  expireOverdue(today: string): Promise<number>;
}
