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
    .min(10, 'A senha deve ter pelo menos 10 caracteres.')
    .max(200, 'Senha muito longa.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type AdminSetupInput = z.infer<typeof adminSetupSchema>;
