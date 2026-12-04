import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ProductService } from '../services/product.service.ts';
import { FakeStorage, ProductRepositoryInMemory, fakeMp4, fakePng } from './product-test-doubles.ts';

const categoryId = randomUUID();

function payload(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    name: 'Tag Colar + Par',
    categoryId,
    dimension: '8,8 x 4,8cm',
    leadTime: '7 a 10 dias úteis',
    description: 'Descrição',
    active: true,
    tiers: [
      { quantity: 250, price: 290 },
      { quantity: 100, price: 155 },
    ],
    groups: [{ name: 'Papel', options: [{ label: 'Couchê 250g', extraPrice: 0 }, { label: 'Kraft', extraPrice: 20 }] }],
    images: [],
    video: null,
    ...overrides,
  });
}

describe('ProductService', () => {
  let repository: ProductRepositoryInMemory;
  let storage: FakeStorage;
  let service: ProductService;

  beforeEach(() => {
    repository = new ProductRepositoryInMemory();
    repository.categories.set(categoryId, 'Tags para Joias');
    storage = new FakeStorage();
    service = new ProductService(repository, storage);
  });

  it('cria produto com fotos e vídeo enviados ao storage, ordenando as quantidades', async () => {
    const product = await service.create(
      payload({
        images: [{ source: 'upload', index: 1 }, { source: 'upload', index: 0 }],
        video: { type: 'file', source: 'upload' },
      }),
      { images: [fakePng('a.png'), fakePng('b.png')], video: fakeMp4() },
    );

    expect(product.images).toHaveLength(2);
    expect(product.video).toMatchObject({ type: 'file', name: 'video.mp4' });
    expect(product.tiers.map(t => t.quantity)).toEqual([100, 250]);
    expect(storage.stored.size).toBe(3);
  });

  it('não deixa arquivos órfãos quando o banco falha ao criar', async () => {
    repository.failNextWrite = true;

    await expect(
      service.create(payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fakePng()] }),
    ).rejects.toThrow('falha simulada');

    expect(storage.stored.size).toBe(0);
    expect(storage.removed).toHaveLength(1);
  });

  it('rejeita arquivo com conteúdo que não é imagem', async () => {
    const fake = { buffer: Buffer.from('<?php echo 1; ?>'), mimetype: 'image/png', size: 16, originalname: 'x.png' };

    await expect(
      service.create(payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fake] }),
    ).rejects.toMatchObject({ statusCode: 415 });
    expect(storage.stored.size).toBe(0);
  });

  it('rejeita arquivos que não conferem com o payload', async () => {
    await expect(service.create(payload(), { images: [fakePng()] })).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.create(payload({ video: { type: 'file', source: 'upload' } }), { images: [] }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('valida regras do produto (nome, preços, categoria)', async () => {
    await expect(service.create(payload({ name: '  ' }), { images: [] })).rejects.toThrow('Informe o nome do produto.');
    await expect(
      service.create(payload({ tiers: [{ quantity: 100, price: 0 }] }), { images: [] }),
    ).rejects.toThrow('Preencha o preço de todas as quantidades.');
    await expect(
      service.create(payload({ categoryId: randomUUID() }), { images: [] }),
    ).rejects.toMatchObject({ statusCode: 400, message: 'Categoria não encontrada.' });
  });

  it('substitui imagem: remove a antiga só depois de atualizar o registro', async () => {
    const created = await service.create(
      payload({ images: [{ source: 'upload', index: 0 }, { source: 'upload', index: 1 }] }),
      { images: [fakePng(), fakePng()] },
    );
    const [keep, replace] = repository.rows[0].snapshot.images;

    const updated = await service.update(
      created.id,
      payload({ images: [{ source: 'upload', index: 0 }, { source: 'existing', id: keep.id }] }),
      { images: [fakePng('nova.png')] },
    );

    expect(updated.images).toHaveLength(2);
    expect(updated.images[1].id).toBe(keep.id);
    expect(storage.removed).toEqual([replace.pathname]);
    expect(storage.stored.has(keep.pathname)).toBe(true);
  });

  it('não apaga do storage foto que está guardada em orçamento (troca, exclusão e faxina)', async () => {
    const created = await service.create(payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fakePng()] });
    const [photo] = repository.rows[0].snapshot.images;
    repository.quotedPathnames.add(photo.pathname);

    await service.update(created.id, payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fakePng('nova.png')] });
    expect(storage.removed).not.toContain(photo.pathname);

    await service.delete(created.id);
    expect(storage.removed).not.toContain(photo.pathname);
    expect(storage.stored.has(photo.pathname)).toBe(true);
  });

  it('mantém as imagens antigas se a atualização falhar e descarta as novas', async () => {
    const created = await service.create(payload({ images: [{ source: 'upload', index: 0 }] }), {
      images: [fakePng()],
    });
    const [old] = repository.rows[0].snapshot.images;
    repository.failNextWrite = true;

    await expect(
      service.update(created.id, payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fakePng()] }),
    ).rejects.toThrow('falha simulada');

    expect(storage.stored.has(old.pathname)).toBe(true);
    expect(storage.stored.size).toBe(1);
  });

  it('não aceita imagem existente de outro produto', async () => {
    const created = await service.create(payload(), { images: [] });

    await expect(
      service.update(created.id, payload({ images: [{ source: 'existing', id: randomUUID() }] }), { images: [] }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('troca vídeo enviado por link e remove o arquivo antigo', async () => {
    const created = await service.create(payload({ video: { type: 'file', source: 'upload' } }), {
      images: [],
      video: fakeMp4(),
    });
    const oldVideo = repository.rows[0].snapshot.videoPathname!;

    const updated = await service.update(
      created.id,
      payload({ video: { type: 'url', url: 'https://youtu.be/abcdefghijk' } }),
      { images: [] },
    );

    expect(updated.video).toEqual({ type: 'url', url: 'https://youtu.be/abcdefghijk' });
    expect(storage.removed).toContain(oldVideo);
  });

  it('mantém o vídeo existente quando solicitado', async () => {
    const created = await service.create(payload({ video: { type: 'file', source: 'upload' } }), {
      images: [],
      video: fakeMp4(),
    });

    const updated = await service.update(created.id, payload({ video: { type: 'file', source: 'existing' } }), {
      images: [],
    });

    expect(updated.video).toMatchObject({ type: 'file' });
    expect(storage.removed).toHaveLength(0);
  });

  it('exclui produto e remove suas mídias do storage', async () => {
    const created = await service.create(
      payload({ images: [{ source: 'upload', index: 0 }], video: { type: 'file', source: 'upload' } }),
      { images: [fakePng()], video: fakeMp4() },
    );

    await service.delete(created.id);

    expect(repository.rows).toHaveLength(0);
    expect(storage.stored.size).toBe(0);
    await expect(service.delete(created.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('faxina remove do storage só arquivos do catálogo sem uso e antigos', async () => {
    const kept = await service.create(payload({ images: [{ source: 'upload', index: 0 }] }), { images: [fakePng()] });
    const keptPath = repository.rows.find(row => row.dto.id === kept.id)!.snapshot.images[0].pathname;

    // Sobra de uma exclusão que falhou antes + um envio recente ainda em andamento.
    storage.stored.add('products/images/sobra.jpg');
    storage.uploadedAt.set('products/images/sobra.jpg', new Date(Date.now() - 60 * 60 * 1000));
    storage.stored.add('products/images/recente.jpg');
    storage.uploadedAt.set('products/images/recente.jpg', new Date());

    const result = await service.cleanupOrphanMedia();

    expect(result).toEqual({ removed: 1 });
    expect(storage.stored.has('products/images/sobra.jpg')).toBe(false);
    expect(storage.stored.has('products/images/recente.jpg')).toBe(true);
    expect(storage.stored.has(keptPath)).toBe(true);
  });

  it('ao excluir um produto também limpa sobras antigas do storage', async () => {
    const created = await service.create(payload(), { images: [] });
    storage.stored.add('products/videos/sobra.mp4');
    storage.uploadedAt.set('products/videos/sobra.mp4', new Date(Date.now() - 60 * 60 * 1000));

    await service.delete(created.id);

    expect(storage.stored.has('products/videos/sobra.mp4')).toBe(false);
  });

  it('catálogo público só mostra produtos visíveis', async () => {
    const created = await service.create(payload(), { images: [] });
    await service.setVisibility(created.id, { active: false });

    expect(await service.listPublic()).toHaveLength(0);
    expect(await service.listAdmin()).toHaveLength(1);
    await expect(service.getPublic(created.id)).rejects.toMatchObject({ statusCode: 404 });
  });
});
