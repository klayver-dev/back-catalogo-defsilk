import { del, list, put } from '@vercel/blob';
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
  /** Remove arquivos do storage sem interromper o fluxo (com novas tentativas); falhas são registradas. */
  removeQuietly(pathnames: string[]): Promise<void>;
  /** Lista os arquivos do catálogo (somente as pastas de produtos deste projeto). */
  listCatalogFiles(): Promise<{ pathname: string; uploadedAt: Date }[]>;
}

/** Pastas usadas por este catálogo no Blob. Nada fora delas é listado ou apagado. */
export const FOLDERS: Record<MediaKind, string> = {
  image: 'products/images',
  video: 'products/videos',
};

const MULTIPART_THRESHOLD = 8 * 1024 * 1024;
const DELETE_ATTEMPTS = 3;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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

    for (let attempt = 1; attempt <= DELETE_ATTEMPTS; attempt++) {
      try {
        await del(pathnames, { token: getToken() });
        return;
      } catch (error) {
        if (attempt === DELETE_ATTEMPTS) {
          // O registro no banco já está consistente; a faxina de arquivos sem uso remove depois.
          console.error(`[storage] falha ao remover ${pathnames.length} arquivo(s):`, pathnames, error);
          return;
        }
        await wait(300 * attempt);
      }
    }
  }

  async listCatalogFiles() {
    const token = getToken();
    const files: { pathname: string; uploadedAt: Date }[] = [];

    for (const folder of Object.values(FOLDERS)) {
      let cursor: string | undefined;
      do {
        const page = await list({ token, prefix: `${folder}/`, cursor, limit: 1000 });
        files.push(...page.blobs.map(blob => ({ pathname: blob.pathname, uploadedAt: blob.uploadedAt })));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    }

    return files;
  }
}
