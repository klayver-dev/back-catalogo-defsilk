import { AppError } from '../../../utils/app-error.ts';

/** Teto de qualquer valor do orçamento: R$ 20 milhões (cabe com folga em INTEGER e em Number). */
export const MAX_CENTS = 2_000_000_000;
export const MAX_QUANTITY = 1_000_000;
/** Percentual em pontos-base: 10000 = 100%. */
export const MAX_PERCENT_BP = 10_000;

export type DiscountType = 'FIXED' | 'PERCENT';

export type ItemValues = { quantity: number; unitPriceCents: number; discountCents: number };

export type QuoteTotals = {
  subtotalCents: number;
  itemsDiscountCents: number;
  discountCents: number;
  totalCents: number;
};

const invalid = (message: string) => new AppError(message, 400, 'VALIDATION_ERROR');

function assertCents(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw invalid(`${label} inválido.`);
  if (value > MAX_CENTS) throw invalid(`${label} acima do limite permitido.`);
}

/** Total da linha = quantidade × preço unitário − desconto da linha (tudo em centavos inteiros). */
export function calcItemTotal({ quantity, unitPriceCents, discountCents }: ItemValues) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw invalid('Quantidade inválida.');
  assertCents(unitPriceCents, 'Preço unitário');
  assertCents(discountCents, 'Desconto do item');

  const gross = quantity * unitPriceCents;
  if (gross > MAX_CENTS) throw invalid('Valor do item acima do limite permitido.');
  if (discountCents > gross) throw invalid('O desconto do item não pode ser maior que o valor do item.');

  return { grossCents: gross, totalCents: gross - discountCents };
}

/**
 * Totais do orçamento. O desconto geral incide sobre o valor já com os descontos dos itens.
 * Percentual em pontos-base com arredondamento meio-para-cima, só em inteiros (sem erro de ponto flutuante).
 */
export function calcQuoteTotals(items: ItemValues[], discountType: DiscountType, discountValue: number): QuoteTotals {
  let subtotalCents = 0;
  let itemsDiscountCents = 0;

  for (const item of items) {
    const { grossCents } = calcItemTotal(item);
    subtotalCents += grossCents;
    itemsDiscountCents += item.discountCents;
  }

  if (subtotalCents > MAX_CENTS) throw invalid('Valor do orçamento acima do limite permitido.');

  const afterItems = subtotalCents - itemsDiscountCents;
  if (!Number.isSafeInteger(discountValue) || discountValue < 0) throw invalid('Desconto geral inválido.');

  let discountCents: number;
  if (discountType === 'PERCENT') {
    if (discountValue > MAX_PERCENT_BP) throw invalid('O desconto geral não pode passar de 100%.');
    discountCents = Math.floor((afterItems * discountValue + MAX_PERCENT_BP / 2) / MAX_PERCENT_BP);
  } else {
    if (discountValue > afterItems) throw invalid('O desconto geral não pode ser maior que o valor dos itens.');
    discountCents = discountValue;
  }

  return { subtotalCents, itemsDiscountCents, discountCents, totalCents: afterItems - discountCents };
}
