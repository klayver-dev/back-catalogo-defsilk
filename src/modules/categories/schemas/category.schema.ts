import { z } from 'zod';

export const categoryNameSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60, 'Nome muito longo (máx. 60).'),
});

export const categoryIdSchema = z.uuid('Categoria inválida.');

export const categoryOrderSchema = z.object({
  ids: z
    .array(z.uuid('Categoria inválida.'))
    .refine(ids => new Set(ids).size === ids.length, 'Categorias repetidas na ordenação.'),
});
