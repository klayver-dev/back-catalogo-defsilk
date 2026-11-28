import multer from 'multer';
import { MEDIA_RULES } from '../modules/storage/utils/file-type.ts';

export const MAX_PRODUCT_IMAGES = 3;

/**
 * Recebe os arquivos em memória apenas durante a requisição: o destino permanente é o Vercel Blob.
 * O limite aqui é o teto geral; tipo e tamanho por mídia são validados no módulo de storage.
 */
export const productMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MEDIA_RULES.video.maxBytes,
    files: MAX_PRODUCT_IMAGES + 1,
    fields: 5,
    fieldSize: 256 * 1024,
  },
}).fields([
  { name: 'images', maxCount: MAX_PRODUCT_IMAGES },
  { name: 'video', maxCount: 1 },
]);
