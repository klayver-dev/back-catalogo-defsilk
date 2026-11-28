import { del, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { env } from '../../../config/env.ts';
import { AppError } from '../../../utils/app-error.ts';
import { validateMediaFile, type MediaKind, type UploadedFile } from '../utils/file-type.ts';

export type StoredFile = {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
};

export interface StorageServiceInterface {
  /** Valida e envia vários arquivos. Se algum falhar, remove os que já subiram e lança erro. */
  uploadMany(files: UploadedFile[], kind: MediaKind): Promise<StoredFile[]>;
  /** Remove arquivos do storage sem interromper o fluxo; falhas são registradas. */
  removeQuietly(pathnames: string[]): Promise<void>;
}

const FOLDERS: Record<MediaKind, string> = {
  image: 'products/images',
  video: 'products/videos',
};

const MULTIPART_THRESHOLD = 8 * 1024 * 1024;

function getToken() {
  if (!env.BLOB_READ_WRITE_TOKEN) {
    throw new AppError('Armazenamento de arquivos não configurado.', 503, 'STORAGE_NOT_CONFIGURED');
  }
  return env.BLOB_READ_WRITE_TOKEN;
}

/** Toda a comunicação com o Vercel Blob fica concentrada aqui. */
export class VercelBlobStorageService implements StorageServiceInterface {
  async uploadMany(files: UploadedFile[], kind: MediaKind): Promise<StoredFile[]> {
    if (files.length === 0) return [];

    // Valida todos antes de enviar qualquer um.
    const validated = files.map(file => ({ file, ...validateMediaFile(file, kind) }));
    const token = getToken();

    const results = await Promise.allSettled(
      validated.map(async ({ file, contentType, extension }) => {
        // Nome gerado no servidor: evita colisões e nomes inseguros vindos do cliente.
        const pathname = `${FOLDERS[kind]}/${randomUUID()}.${extension}`;
        const blob = await put(pathname, file.buffer, {
          access: 'public',
          contentType,
          token,
          addRandomSuffix: false,
          multipart: file.size > MULTIPART_THRESHOLD,
        });
        return { url: blob.url, pathname: blob.pathname, contentType, size: file.size };
      }),
    );

    const uploaded = results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []));

    if (uploaded.length !== files.length) {
      const failure = results.find(result => result.status === 'rejected');
      console.error('[storage] falha no upload:', failure?.status === 'rejected' ? failure.reason : undefined);
      await this.removeQuietly(uploaded.map(file => file.pathname));
      throw new AppError('Não foi possível enviar o arquivo. Tente novamente.', 502, 'UPLOAD_FAILED');
    }

    return uploaded;
  }

  async removeQuietly(pathnames: string[]) {
    if (pathnames.length === 0) return;

    try {
      await del(pathnames, { token: getToken() });
    } catch (error) {
      // O registro no banco já está consistente; apenas reportamos o arquivo que ficou para trás.
      console.error(`[storage] falha ao remover ${pathnames.length} arquivo(s):`, pathnames, error);
    }
  }
}
