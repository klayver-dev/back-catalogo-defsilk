import { z } from 'zod';
import { MAX_PRODUCT_IMAGES } from '../../../middlewares/upload.middleware.ts';

const money = (label: string) =>
  z
    .number({ error: `${label} inválido.` })
    .finite()
    .max(1_000_000, `${label} muito alto.`)
    .transform(value => Math.round(value * 100) / 100);

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} deve ter no máximo ${max} caracteres.`);

const tierSchema = z.object({
  quantity: z.number().int('Quantidade deve ser um número inteiro.').positive('Quantidade deve ser maior que zero.').max(1_000_000),
  price: money('Preço').refine(value => value > 0, 'Preencha o preço de todas as quantidades.'),
});

const optionSchema = z.object({
  label: text(120, 'Opção').min(1, 'Informe o nome da opção.'),
  extraPrice: money('Valor adicional').refine(value => value >= 0, 'Valor adicional não pode ser negativo.'),
});

const groupSchema = z.object({
  name: text(60, 'Grupo').min(1, 'Informe o nome do grupo de variação.'),
  options: z.array(optionSchema).min(1, 'Cada grupo precisa de pelo menos uma opção.').max(30),
});

const imageRefSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('existing'), id: z.uuid('Imagem inválida.') }),
  z.object({ source: z.literal('upload'), index: z.number().int().min(0).max(MAX_PRODUCT_IMAGES - 1) }),
]);

const videoSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('url'),
      url: z
        .url({ protocol: /^https$/, error: 'Cole um link começando com https://' })
        .max(500, 'Link muito longo.'),
    }),
    // Arquivo: mantém o já salvo ("existing") ou usa o enviado no campo `video` ("upload").
    z.object({ type: z.literal('file'), source: z.enum(['existing', 'upload']) }),
  ])
  .nullable();

/** Dados do produto enviados no campo `data` (JSON) do multipart. */
export const productPayloadSchema = z.object({
  name: text(120, 'Nome').min(1, 'Informe o nome do produto.'),
  categoryId: z.uuid('Selecione uma categoria.'),
  dimension: text(120, 'Dimensão').default(''),
  leadTime: text(80, 'Prazo de produção').default(''),
  description: text(5000, 'Descrição').default(''),
  active: z.boolean().default(true),
  tiers: z
    .array(tierSchema)
    .min(1, 'Adicione pelo menos uma quantidade.')
    .max(20)
    .refine(tiers => new Set(tiers.map(t => t.quantity)).size === tiers.length, 'Há quantidades repetidas.')
    .transform(tiers => [...tiers].sort((a, b) => a.quantity - b.quantity)),
  groups: z.array(groupSchema).max(10).default([]),
  images: z.array(imageRefSchema).max(MAX_PRODUCT_IMAGES, `Máximo de ${MAX_PRODUCT_IMAGES} fotos.`).default([]),
  video: videoSchema.default(null),
});

export const productIdSchema = z.uuid('Produto inválido.');

export const visibilitySchema = z.object({ active: z.boolean({ error: 'Informe a visibilidade.' }) });

export type ProductPayload = z.infer<typeof productPayloadSchema>;
