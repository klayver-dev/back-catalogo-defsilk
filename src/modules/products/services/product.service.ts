import { AppError } from '../../../utils/app-error.ts';
import {
  VercelBlobStorageService,
  type StorageServiceInterface,
  type StoredFile,
} from '../../storage/services/storage.service.ts';
import type { UploadedFile } from '../../storage/utils/file-type.ts';
import type { ProductRepositoryInterface } from '../interfaces/product-repository.interface.ts';
import type {
  ImagePlanItem,
  ProductMediaSnapshot,
  ProductWriteData,
  VideoRecord,
} from '../interfaces/product.interface.ts';
import { ProductRepository } from '../repositories/product.repository.ts';
import {
  productIdSchema,
  productPayloadSchema,
  visibilitySchema,
  type ProductPayload,
} from '../schemas/product.schema.ts';

export type ProductFiles = {
  images: UploadedFile[];
  video?: UploadedFile;
};

type UploadedMedia = {
  images: StoredFile[];
  video?: StoredFile & { name: string | null };
};

// Arquivos muito recentes podem ser de um envio em andamento: a faxina não toca neles.
const ORPHAN_MIN_AGE_MS = 10 * 60 * 1000;

const notFound = () => new AppError('Produto não encontrado.', 404, 'NOT_FOUND');

function parsePayload(raw: unknown): ProductPayload {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new AppError('Dados do produto não informados.', 400, 'VALIDATION_ERROR');
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError('Dados do produto inválidos.', 400, 'VALIDATION_ERROR');
  }

  return productPayloadSchema.parse(json);
}

/** Garante que cada arquivo enviado é referenciado exatamente uma vez no payload. */
function assertFileReferences(payload: ProductPayload, files: ProductFiles) {
  const uploadIndexes = payload.images.flatMap(image => (image.source === 'upload' ? [image.index] : []));
  const expected = files.images.map((_, index) => index);

  const sameSet =
    uploadIndexes.length === expected.length && [...uploadIndexes].sort((a, b) => a - b).every((v, i) => v === expected[i]);

  if (!sameSet) {
    throw new AppError('As fotos enviadas não conferem com os dados do produto.', 400, 'VALIDATION_ERROR');
  }

  const wantsVideoUpload = payload.video?.type === 'file' && payload.video.source === 'upload';

  if (wantsVideoUpload !== Boolean(files.video)) {
    throw new AppError('O vídeo enviado não confere com os dados do produto.', 400, 'VALIDATION_ERROR');
  }
}

function existingImageIds(payload: ProductPayload) {
  return payload.images.flatMap(image => (image.source === 'existing' ? [image.id] : []));
}

export class ProductService {
  constructor(
    private productRepository: ProductRepositoryInterface = new ProductRepository(),
    private storage: StorageServiceInterface = new VercelBlobStorageService(),
  ) {}

  /* ---------- Catálogo público (somente produtos visíveis) ---------- */

  async listPublic() {
    return this.productRepository.findMany({ activeOnly: true });
  }

  async getPublic(id: unknown) {
    const product = await this.productRepository.findById(productIdSchema.parse(id), { activeOnly: true });
    if (!product) throw notFound();
    return product;
  }

  /* ---------- Administração ---------- */

  async listAdmin() {
    return this.productRepository.findMany({ activeOnly: false });
  }

  async getAdmin(id: unknown) {
    const product = await this.productRepository.findById(productIdSchema.parse(id), { activeOnly: false });
    if (!product) throw notFound();
    return product;
  }

  async create(rawData: unknown, files: ProductFiles) {
    const payload = parsePayload(rawData);
    assertFileReferences(payload, files);

    if (existingImageIds(payload).length > 0 || (payload.video?.type === 'file' && payload.video.source === 'existing')) {
      throw new AppError('Produto novo não possui mídias existentes.', 400, 'VALIDATION_ERROR');
    }

    await this.assertCategory(payload.categoryId);

    const uploaded = await this.uploadMedia(files);

    try {
      return await this.productRepository.create(this.buildWriteData(payload, uploaded, null));
    } catch (error) {
      // O registro não foi criado: os arquivos recém-enviados ficariam órfãos.
      await this.storage.removeQuietly(this.uploadedPathnames(uploaded));
      throw error;
    }
  }

  async update(id: unknown, rawData: unknown, files: ProductFiles) {
    const productId = productIdSchema.parse(id);
    const current = await this.productRepository.findMediaSnapshot(productId);
    if (!current) throw notFound();

    const payload = parsePayload(rawData);
    assertFileReferences(payload, files);

    const keptIds = existingImageIds(payload);
    const currentIds = new Set(current.images.map(image => image.id));

    if (new Set(keptIds).size !== keptIds.length || keptIds.some(imageId => !currentIds.has(imageId))) {
      throw new AppError('Foto inválida para este produto.', 400, 'VALIDATION_ERROR');
    }

    const keepsVideoFile = payload.video?.type === 'file' && payload.video.source === 'existing';

    if (keepsVideoFile && current.videoType !== 'FILE') {
      throw new AppError('Este produto não possui vídeo enviado.', 400, 'VALIDATION_ERROR');
    }

    await this.assertCategory(payload.categoryId);

    const uploaded = await this.uploadMedia(files);

    let product;
    try {
      product = await this.productRepository.update(productId, this.buildWriteData(payload, uploaded, current));
    } catch (error) {
      // Mantém as mídias antigas intactas e descarta as novas.
      await this.storage.removeQuietly(this.uploadedPathnames(uploaded));
      throw error;
    }

    // Só depois de o registro apontar para as novas mídias removemos as que saíram.
    const removed = current.images.filter(image => !keptIds.includes(image.id)).map(image => image.pathname);
    if (current.videoType === 'FILE' && current.videoPathname && !keepsVideoFile) {
      removed.push(current.videoPathname);
    }
    await this.removeUnquoted(removed);

    return product;
  }

  async setVisibility(id: unknown, input: unknown) {
    const productId = productIdSchema.parse(id);
    const { active } = visibilitySchema.parse(input);
    const product = await this.productRepository.setActive(productId, active);
    if (!product) throw notFound();
    return product;
  }

  async delete(id: unknown) {
    const productId = productIdSchema.parse(id);
    const current = await this.productRepository.findMediaSnapshot(productId);
    if (!current) throw notFound();

    const deleted = await this.productRepository.delete(productId);
    if (!deleted) throw notFound();

    const pathnames = current.images.map(image => image.pathname);
    if (current.videoPathname) pathnames.push(current.videoPathname);
    await this.removeUnquoted(pathnames);

    // Aproveita para remover sobras de exclusões anteriores que tenham falhado.
    try {
      await this.cleanupOrphanMedia();
    } catch (error) {
      console.error('[storage] faxina de arquivos sem uso falhou:', error);
    }
  }

  /**
   * Remove do Blob os arquivos do catálogo que nenhum produto usa mais.
   * Só considera as pastas deste catálogo e ignora arquivos enviados há menos de 10 minutos.
   */
  async cleanupOrphanMedia() {
    const [files, used] = await Promise.all([
      this.storage.listCatalogFiles(),
      this.productRepository.findAllMediaPathnames(),
    ]);

    const inUse = new Set(used);
    const limit = Date.now() - ORPHAN_MIN_AGE_MS;
    const orphans = files
      .filter(file => !inUse.has(file.pathname) && file.uploadedAt.getTime() < limit)
      .map(file => file.pathname);

    await this.storage.removeQuietly(orphans);
    return { removed: orphans.length };
  }

  /* ---------- Auxiliares ---------- */

  /** Remove mídias que saíram do produto, menos as fotos guardadas em orçamentos (snapshot). */
  private async removeUnquoted(pathnames: string[]) {
    const quoted = new Set(await this.productRepository.findQuotedPathnames(pathnames));
    await this.storage.removeQuietly(pathnames.filter(pathname => !quoted.has(pathname)));
  }

  private async assertCategory(categoryId: string) {
    if (!(await this.productRepository.categoryExists(categoryId))) {
      throw new AppError('Categoria não encontrada.', 400, 'VALIDATION_ERROR');
    }
  }

  private async uploadMedia(files: ProductFiles): Promise<UploadedMedia> {
    const images = await this.storage.uploadMany(files.images, 'image');

    if (!files.video) return { images };

    try {
      const [video] = await this.storage.uploadMany([files.video], 'video');
      return { images, video: { ...video, name: files.video.originalname.slice(0, 200) || null } };
    } catch (error) {
      await this.storage.removeQuietly(images.map(image => image.pathname));
      throw error;
    }
  }

  private uploadedPathnames(uploaded: UploadedMedia) {
    const pathnames = uploaded.images.map(image => image.pathname);
    if (uploaded.video) pathnames.push(uploaded.video.pathname);
    return pathnames;
  }

  private buildWriteData(
    payload: ProductPayload,
    uploaded: UploadedMedia,
    current: ProductMediaSnapshot | null,
  ): ProductWriteData {
    const images: ImagePlanItem[] = payload.images.map(ref =>
      ref.source === 'existing' ? { kind: 'existing', id: ref.id } : { kind: 'new', ...uploaded.images[ref.index] },
    );

    let video: VideoRecord | null = null;
    if (payload.video?.type === 'url') {
      video = { type: 'URL', url: payload.video.url };
    } else if (payload.video?.type === 'file' && payload.video.source === 'upload' && uploaded.video) {
      video = { type: 'FILE', url: uploaded.video.url, pathname: uploaded.video.pathname, name: uploaded.video.name };
    } else if (payload.video?.type === 'file' && current?.videoPathname && current.videoUrl) {
      video = { type: 'FILE', url: current.videoUrl, pathname: current.videoPathname, name: current.videoName };
    }

    return {
      name: payload.name,
      categoryId: payload.categoryId,
      dimension: payload.dimension,
      leadTime: payload.leadTime,
      description: payload.description,
      active: payload.active,
      tiers: payload.tiers,
      groups: payload.groups,
      images,
      video,
    };
  }
}
