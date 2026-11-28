import { z } from 'zod';

export const settingsSchema = z.object({
  storeName: z.string().trim().min(1, 'Informe o nome da loja.').max(80),
  whatsapp: z
    .string()
    .transform(value => value.replace(/\D/g, ''))
    .pipe(z.string().min(10, 'WhatsApp deve ter DDI e DDD (ex.: 5511999998888).').max(15, 'WhatsApp inválido.')),
  instagram: z
    .string()
    .trim()
    .max(200)
    .refine(value => value === '' || /^https:\/\/\S+$/.test(value), 'O link do Instagram deve começar com https://'),
  heroTitle: z.string().trim().min(1, 'Informe o título do banner.').max(160),
  heroHighlight: z.string().trim().max(160),
});

/** Valores iniciais (os mesmos do catálogo original), usados até o administrador salvar os seus. */
export const DEFAULT_SETTINGS = {
  storeName: 'Déf Silk',
  whatsapp: '5500000000000',
  instagram: 'https://instagram.com/',
  heroTitle: 'Escolha seus itens e coloque no carrinho,',
  heroHighlight: 'depois finalize o pedido no WhatsApp',
};
