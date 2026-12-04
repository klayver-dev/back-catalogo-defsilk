import { z } from 'zod';
import { MAX_CENTS, MAX_PERCENT_BP, MAX_QUANTITY } from '../utils/quote-calc.ts';

const text = (max: number, label: string) => z.string().trim().max(max, `${label} muito longo.`).default('');
const cents = (label: string) =>
  z.number({ error: `${label} inválido.` }).int(`${label} deve estar em centavos.`).min(0, `${label} não pode ser negativo.`).max(MAX_CENTS, `${label} acima do limite.`);

export const quoteItemInputSchema = z
  .object({
    /** Item que já estava no rascunho (mantém a foto e o produto de origem do snapshot). */
    id: z.uuid('Item inválido.').optional(),
    /** Produto do catálogo para um item novo. */
    productId: z.uuid('Produto inválido.').optional(),
    name: z.string().trim().min(1, 'Informe o nome do produto.').max(200, 'Nome do produto muito longo.'),
    description: text(2000, 'Descrição do produto'),
    unitLabel: text(80, 'Unidade'),
    quantity: z
      .number({ error: 'Quantidade inválida.' })
      .int('A quantidade deve ser um número inteiro.')
      .min(1, 'A quantidade mínima é 1.')
      .max(MAX_QUANTITY, 'Quantidade acima do limite.'),
    unitPriceCents: cents('Preço unitário'),
    discountCents: cents('Desconto do item').default(0),
  })
  .refine(item => item.id || item.productId, { message: 'Escolha um produto do catálogo.', path: ['productId'] });

export const quoteDraftSchema = z
  .object({
    client: z.string().trim().min(1, 'Informe o cliente.').max(160, 'Nome do cliente muito longo.'),
    title: text(160, 'Título'),
    description: text(4000, 'Descrição'),
    issueDate: z.iso.date('Data de emissão inválida.'),
    validUntil: z.iso.date('Data de validade inválida.'),
    deliveryTime: text(200, 'Prazo de entrega'),
    paymentTerms: text(500, 'Condições de pagamento'),
    notes: text(4000, 'Observações'),
    discountType: z.enum(['FIXED', 'PERCENT'], { error: 'Tipo de desconto inválido.' }).default('FIXED'),
    /** Centavos (FIXED) ou pontos-base (PERCENT, 1250 = 12,50%). */
    discountValue: z.number({ error: 'Desconto geral inválido.' }).int('Desconto geral inválido.').min(0, 'O desconto não pode ser negativo.').default(0),
    items: z.array(quoteItemInputSchema).max(200, 'Máximo de 200 itens por orçamento.').default([]),
  })
  .refine(data => data.validUntil >= data.issueDate, { message: 'A validade não pode ser antes da emissão.', path: ['validUntil'] })
  .refine(data => data.discountType !== 'PERCENT' || data.discountValue <= MAX_PERCENT_BP, {
    message: 'O desconto geral não pode passar de 100%.',
    path: ['discountValue'],
  });

export type QuoteDraftInput = z.infer<typeof quoteDraftSchema>;
export type QuoteItemInput = z.infer<typeof quoteItemInputSchema>;

export const quoteIdSchema = z.uuid('Orçamento inválido.');

/** Token do link público: 32 caracteres base64url (192 bits aleatórios). */
export const publicTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/, 'Link de orçamento inválido.');

export const viewSchema = z.object({ visitId: z.uuid('Visita inválida.') });

export const acceptSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome de quem está aprovando.').max(120, 'Nome muito longo.'),
});

export const rejectSchema = z.object({
  reason: z.string().trim().max(1000, 'Motivo muito longo.').default(''),
});
