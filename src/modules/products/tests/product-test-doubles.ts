import { randomUUID } from 'node:crypto';
import type { StorageServiceInterface, StoredFile } from '../../storage/services/storage.service.ts';
import { validateMediaFile, type MediaKind, type UploadedFile } from '../../storage/utils/file-type.ts';
import type { ProductRepositoryInterface } from '../interfaces/product-repository.interface.ts';
import type { ProductDTO, ProductMediaSnapshot, ProductWriteData } from '../interfaces/product.interface.ts';

type Row = { dto: ProductDTO; snapshot: ProductMediaSnapshot };

export class ProductRepositoryInMemory implements ProductRepositoryInterface {
  rows: Row[] = [];
  categories = new Map<string, string>();
  failNextWrite = false;
  /** Fotos usadas por orçamentos (simula quote_items.imagePathname). */
  quotedPathnames = new Set<string>();

  async findMany({ activeOnly }: { activeOnly: boolean }) {
    return this.rows.map(row => row.dto).filter(product => !activeOnly || product.active);
  }

  async findById(id: string, { activeOnly }: { activeOnly: boolean }) {
    const product = this.rows.find(row => row.dto.id === id)?.dto;
    return product && (!activeOnly || product.active) ? product : null;
  }

  async findMediaSnapshot(id: string) {
    return this.rows.find(row => row.dto.id === id)?.snapshot ?? null;
  }

  async categoryExists(categoryId: string) {
    return this.categories.has(categoryId);
  }

  async create(data: ProductWriteData) {
    this.guard();
    const row = this.toRow(randomUUID(), data, []);
    this.rows.push(row);
    return row.dto;
  }

  async update(id: string, data: ProductWriteData) {
    this.guard();
    const index = this.rows.findIndex(row => row.dto.id === id);
    const row = this.toRow(id, data, this.rows[index].snapshot.images);
    this.rows[index] = row;
    return row.dto;
  }

  async setActive(id: string, active: boolean) {
    const row = this.rows.find(item => item.dto.id === id);
    if (!row) return null;
    row.dto.active = active;
    return row.dto;
  }

  async findAllMediaPathnames() {
    return [
      ...this.rows.flatMap(row => [
        ...row.snapshot.images.map(image => image.pathname),
        ...(row.snapshot.videoPathname ? [row.snapshot.videoPathname] : []),
      ]),
      ...this.quotedPathnames,
    ];
  }

  async findQuotedPathnames(pathnames: string[]) {
    return pathnames.filter(pathname => this.quotedPathnames.has(pathname));
  }

  async delete(id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter(row => row.dto.id !== id);
    return this.rows.length < before;
  }

  private guard() {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('falha simulada no banco');
    }
  }

  private toRow(id: string, data: ProductWriteData, previousImages: { id: string; pathname: string }[]): Row {
    const images = data.images.map(image =>
      image.kind === 'existing'
        ? previousImages.find(previous => previous.id === image.id)!
        : { id: randomUUID(), pathname: image.pathname },
    );
    const now = new Date().toISOString();

    return {
      snapshot: {
        id,
        images,
        videoType: data.video?.type ?? null,
        videoUrl: data.video?.url ?? null,
        videoPathname: data.video?.type === 'FILE' ? data.video.pathname : null,
        videoName: data.video?.type === 'FILE' ? data.video.name : null,
      },
      dto: {
        id,
        name: data.name,
        categoryId: data.categoryId,
        category: { id: data.categoryId, name: this.categories.get(data.categoryId) ?? '' },
        dimension: data.dimension,
        leadTime: data.leadTime,
        description: data.description,
        active: data.active,
        images: images.map(image => ({ id: image.id, url: `https://blob.test/${image.pathname}` })),
        video:
          data.video?.type === 'URL'
            ? { type: 'url', url: data.video.url }
            : data.video
              ? { type: 'file', url: data.video.url, name: data.video.name }
              : null,
        tiers: data.tiers.map(tier => ({ id: randomUUID(), ...tier })),
        groups: data.groups.map(group => ({
          id: randomUUID(),
          name: group.name,
          options: group.options.map(option => ({ id: randomUUID(), ...option })),
        })),
        createdAt: now,
        updatedAt: now,
      },
    };
  }
}

/** Storage falso que registra uploads e remoções (sem rede). */
export class FakeStorage implements StorageServiceInterface {
  stored = new Set<string>();
  uploadedAt = new Map<string, Date>();
  removed: string[] = [];
  failUploads = false;

  async uploadMany(files: UploadedFile[], kind: MediaKind): Promise<StoredFile[]> {
    const validated = files.map(file => ({ file, ...validateMediaFile(file, kind) }));
    if (this.failUploads) throw new Error('upload falhou');
    return validated.map(({ file, contentType, extension }) => {
      const pathname = `products/${kind}s/${randomUUID()}.${extension}`;
      this.stored.add(pathname);
      this.uploadedAt.set(pathname, new Date(Date.now() - 60 * 60 * 1000));
      return { url: `https://blob.test/${pathname}`, pathname, contentType, size: file.size };
    });
  }

  async listCatalogFiles() {
    return [...this.stored].map(pathname => ({ pathname, uploadedAt: this.uploadedAt.get(pathname) ?? new Date() }));
  }

  async removeQuietly(pathnames: string[]) {
    pathnames.forEach(pathname => {
      this.stored.delete(pathname);
      this.removed.push(pathname);
    });
  }
}

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const MP4_HEADER = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

export function fakePng(name = 'foto.png'): UploadedFile {
  return { buffer: PNG_HEADER, mimetype: 'image/png', size: PNG_HEADER.length, originalname: name };
}

export function fakeMp4(name = 'video.mp4'): UploadedFile {
  return { buffer: MP4_HEADER, mimetype: 'video/mp4', size: MP4_HEADER.length, originalname: name };
}
