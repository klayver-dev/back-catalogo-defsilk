import { describe, expect, it } from 'vitest';
import { detectMimeType, validateMediaFile } from '../utils/file-type.ts';

const file = (bytes: number[], size = bytes.length) => ({
  buffer: Buffer.from(bytes),
  mimetype: 'application/octet-stream',
  size,
  originalname: 'arquivo',
});

describe('validação de arquivos', () => {
  it('detecta o tipo pelo conteúdo', () => {
    expect(detectMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectMimeType(Buffer.from('RIFF0000WEBPVP8 ', 'latin1'))).toBe('image/webp');
    expect(detectMimeType(Buffer.from('GIF89a', 'latin1'))).toBeNull();
  });

  it('aceita imagem válida e define a extensão', () => {
    expect(validateMediaFile(file([0xff, 0xd8, 0xff, 0xe0]), 'image')).toEqual({
      contentType: 'image/jpeg',
      extension: 'jpg',
    });
  });

  it('rejeita tipo não permitido, vídeo no lugar de imagem e tamanho excedido', () => {
    expect(() => validateMediaFile(file([0x47, 0x49, 0x46, 0x38]), 'image')).toThrow(/não permitido/);
    expect(() => validateMediaFile(file([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]), 'image')).toThrow(
      /não permitido/,
    );
    expect(() => validateMediaFile(file([0xff, 0xd8, 0xff], 6 * 1024 * 1024), 'image')).toThrow(/muito grande/);
  });
});
