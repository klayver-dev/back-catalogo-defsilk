import { AppError } from '../../../utils/app-error.ts';

export type MediaKind = 'image' | 'video';

export type UploadedFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
};

type FileRule = {
  mimeTypes: Record<string, string>; // mimetype -> extensão
  maxBytes: number;
  label: string;
};

export const MEDIA_RULES: Record<MediaKind, FileRule> = {
  image: {
    mimeTypes: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
    maxBytes: 5 * 1024 * 1024,
    label: 'Imagem',
  },
  video: {
    mimeTypes: { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' },
    maxBytes: 50 * 1024 * 1024,
    label: 'Vídeo',
  },
};

/** Detecta o tipo real pelo conteúdo (assinatura), sem confiar no mimetype enviado pelo cliente. */
export function detectMimeType(buffer: Buffer): string | null {
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString('latin1');

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  if (buffer.length >= 12 && ascii(4, 8) === 'ftyp') {
    return ascii(8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
  }

  return null;
}

/** Valida tipo e tamanho. Retorna o content-type confiável e a extensão a usar no Blob. */
export function validateMediaFile(file: UploadedFile, kind: MediaKind) {
  const rule = MEDIA_RULES[kind];

  if (file.size <= 0) {
    throw new AppError(`${rule.label} vazio(a).`, 400, 'INVALID_FILE');
  }

  if (file.size > rule.maxBytes) {
    const maxMb = Math.round(rule.maxBytes / 1024 / 1024);
    throw new AppError(`${rule.label} muito grande (máx. ${maxMb} MB).`, 413, 'FILE_TOO_LARGE');
  }

  const detected = detectMimeType(file.buffer);
  const extension = detected ? rule.mimeTypes[detected] : undefined;

  if (!detected || !extension) {
    const allowed = Object.values(rule.mimeTypes).join(', ').toUpperCase();
    throw new AppError(`Formato de ${rule.label.toLowerCase()} não permitido. Use ${allowed}.`, 415, 'INVALID_FILE_TYPE');
  }

  return { contentType: detected, extension };
}
