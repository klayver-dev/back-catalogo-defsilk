import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { Prisma } from '../../generated/prisma/client.ts';
import { AppError } from '../utils/app-error.ts';

type ErrorBody = {
  message: string;
  code?: string;
  issues?: { path: string; message: string }[];
};

const MULTER_MESSAGES: Partial<Record<multer.MulterError['code'], [number, string]>> = {
  LIMIT_FILE_SIZE: [413, 'Arquivo muito grande.'],
  LIMIT_FILE_COUNT: [400, 'Arquivos demais no envio.'],
  LIMIT_UNEXPECTED_FILE: [400, 'Campo de arquivo inesperado ou arquivos demais.'],
  LIMIT_FIELD_VALUE: [413, 'Dados do formulário muito grandes.'],
};

function resolveError(error: unknown): [number, ErrorBody] {
  if (error instanceof AppError) {
    return [error.statusCode, { message: error.message, code: error.code }];
  }

  if (error instanceof ZodError) {
    return [
      400,
      {
        message: error.issues[0]?.message ?? 'Dados inválidos.',
        code: 'VALIDATION_ERROR',
        issues: error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })),
      },
    ];
  }

  if (error instanceof multer.MulterError) {
    const [status, message] = MULTER_MESSAGES[error.code] ?? [400, 'Falha ao processar o upload.'];
    return [status, { message, code: error.code }];
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return [409, { message: 'Registro duplicado.', code: 'CONFLICT' }];
    if (error.code === 'P2003') return [409, { message: 'Registro relacionado em uso.', code: 'CONFLICT' }];
    if (error.code === 'P2025') return [404, { message: 'Registro não encontrado.', code: 'NOT_FOUND' }];
  }

  // JSON malformado no corpo da requisição.
  if (error instanceof SyntaxError && 'body' in error) {
    return [400, { message: 'JSON inválido.', code: 'INVALID_JSON' }];
  }

  return [500, { message: 'Erro interno do servidor.', code: 'INTERNAL_ERROR' }];
}

export function errorMiddleware(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const [status, body] = resolveError(error);

  // Somente erros inesperados são registrados; nunca logamos corpo, cookies ou cabeçalhos.
  if (status >= 500) {
    console.error(`[${req.method} ${req.path}]`, error);
  }

  return res.status(status).json(body);
}

export function notFoundMiddleware(_req: Request, res: Response) {
  return res.status(404).json({ message: 'Rota não encontrada.', code: 'NOT_FOUND' });
}
