import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Informe o e-mail.').pipe(z.email('Informe um e-mail válido.')),
  password: z.string().min(1, 'Informe a senha.').max(200, 'Senha muito longa.'),
});

export const adminSetupSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  email: z.string().trim().toLowerCase().pipe(z.email('Informe um e-mail válido.')),
  password: z
    .string()
    .min(6, 'A senha deve ter pelo menos 6 caracteres.')
    .max(200, 'Senha muito longa.'),
});

/** Edição de administrador: senha opcional (vazia ou ausente mantém a atual). */
export const adminUpdateSchema = z.object({
  name: adminSetupSchema.shape.name,
  email: adminSetupSchema.shape.email,
  password: z.union([z.literal(''), adminSetupSchema.shape.password]).optional(),
});

export const adminIdSchema = z.uuid('Administrador inválido.');

export type LoginInput = z.infer<typeof loginSchema>;
export type AdminSetupInput = z.infer<typeof adminSetupSchema>;
export type AdminUpdateInput = z.infer<typeof adminUpdateSchema>;
