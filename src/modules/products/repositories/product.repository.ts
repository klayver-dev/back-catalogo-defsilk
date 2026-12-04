import type { Prisma } from '../../../../generated/prisma/client.ts';
import { prisma } from '../../../config/prisma.ts';
import type { ProductRepositoryInterface } from '../interfaces/product-repository.interface.ts';
import type { ProductDTO, ProductWriteData } from '../interfaces/product.interface.ts';

const productInclude = {
  category: { select: { id: true, name: true } },
  images: { orderBy: { position: 'asc' }, select: { id: true, url: true } },
  tiers: { orderBy: { position: 'asc' }, select: { id: true, quantity: true, price: true } },
  groups: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      name: true,
      options: { orderBy: { position: 'asc' }, select: { id: true, label: true, extraPrice: true } },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

function toDTO(product: ProductWithRelations): ProductDTO {
  let video: ProductDTO['video'] = null;
  if (product.videoType === 'URL' && product.videoUrl) video = { type: 'url', url: product.videoUrl };
  if (product.videoType === 'FILE' && product.videoUrl) {
    video = { type: 'file', url: product.videoUrl, name: product.videoName };
  }

  return {
    id: product.id,
    name: product.name,
    categoryId: product.categoryId,
    category: product.category,
    dimension: product.dimension,
    leadTime: product.leadTime,
    description: product.description,
    active: product.active,
    images: product.images,
    video,
    tiers: product.tiers.map(tier => ({ ...tier, price: tier.price.toNumber() })),
    groups: product.groups.map(group => ({
      ...group,
      options: group.options.map(option => ({ ...option, extraPrice: option.extraPrice.toNumber() })),
    })),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function scalarFields(data: ProductWriteData) {
  const video = data.video;
  return {
    name: data.name,
    dimension: data.dimension,
    leadTime: data.leadTime,
    description: data.description,
    active: data.active,
    videoType: video?.type ?? null,
    videoUrl: video?.url ?? null,
    videoPathname: video?.type === 'FILE' ? video.pathname : null,
    videoName: video?.type === 'FILE' ? video.name : null,
  };
}

function nestedCreates(data: ProductWriteData) {
  return {
    tiers: {
      create: data.tiers.map((tier, position) => ({
        quantity: tier.quantity,
        price: tier.price.toFixed(2),
        position,
      })),
    },
    groups: {
      create: data.groups.map((group, position) => ({
        name: group.name,
        position,
        options: {
          create: group.options.map((option, optionPosition) => ({
            label: option.label,
            extraPrice: option.extraPrice.toFixed(2),
            position: optionPosition,
          })),
        },
      })),
    },
  };
}

function newImageCreates(data: ProductWriteData) {
  return data.images.flatMap((image, position) =>
    image.kind === 'new'
      ? [{ url: image.url, pathname: image.pathname, contentType: image.contentType, size: image.size, position }]
      : [],
  );
}

export class ProductRepository implements ProductRepositoryInterface {
  async findMany({ activeOnly }: { activeOnly: boolean }) {
    const products = await prisma.product.findMany({
      where: activeOnly ? { active: true } : undefined,
      include: productInclude,
      orderBy: { createdAt: 'desc' },
    });
    return products.map(toDTO);
  }

  async findById(id: string, { activeOnly }: { activeOnly: boolean }) {
    const product = await prisma.product.findFirst({
      where: { id, ...(activeOnly ? { active: true } : {}) },
      include: productInclude,
    });
    return product ? toDTO(product) : null;
  }

  async findMediaSnapshot(id: string) {
    return prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        images: { select: { id: true, pathname: true } },
        videoType: true,
        videoUrl: true,
        videoPathname: true,
        videoName: true,
      },
    });
  }

  async categoryExists(categoryId: string) {
    const count = await prisma.category.count({ where: { id: categoryId } });
    return count > 0;
  }

  async create(data: ProductWriteData) {
    const product = await prisma.product.create({
      data: {
        ...scalarFields(data),
        category: { connect: { id: data.categoryId } },
        ...nestedCreates(data),
        images: { create: newImageCreates(data) },
      },
      include: productInclude,
    });
    return toDTO(product);
  }

  async update(id: string, data: ProductWriteData) {
    const keptImages = data.images.flatMap((image, position) =>
      image.kind === 'existing' ? [{ id: image.id, position }] : [],
    );

    const product = await prisma.$transaction(async tx => {
      await tx.productImage.deleteMany({
        where: { productId: id, id: { notIn: keptImages.map(image => image.id) } },
      });

      for (const image of keptImages) {
        await tx.productImage.update({ where: { id: image.id, productId: id }, data: { position: image.position } });
      }

      // Quantidades e variações são substituídas por completo a cada edição.
      await tx.priceTier.deleteMany({ where: { productId: id } });
      await tx.optionGroup.deleteMany({ where: { productId: id } });

      return tx.product.update({
        where: { id },
        data: {
          ...scalarFields(data),
          category: { connect: { id: data.categoryId } },
          ...nestedCreates(data),
          images: { create: newImageCreates(data) },
        },
        include: productInclude,
      });
    });

    return toDTO(product);
  }

  async setActive(id: string, active: boolean) {
    const result = await prisma.product.updateMany({ where: { id }, data: { active } });
    if (result.count === 0) return null;
    return this.findById(id, { activeOnly: false });
  }

  async findAllMediaPathnames() {
    const [images, videos, quoted] = await Promise.all([
      prisma.productImage.findMany({ select: { pathname: true } }),
      prisma.product.findMany({ where: { videoPathname: { not: null } }, select: { videoPathname: true } }),
      // Foto copiada para um orçamento continua em uso mesmo depois de sair do produto.
      prisma.quoteItem.findMany({ where: { imagePathname: { not: null } }, select: { imagePathname: true }, distinct: ['imagePathname'] }),
    ]);
    return [
      ...images.map(image => image.pathname),
      ...videos.map(video => video.videoPathname!),
      ...quoted.map(item => item.imagePathname!),
    ];
  }

  async findQuotedPathnames(pathnames: string[]) {
    if (pathnames.length === 0) return [];
    const rows = await prisma.quoteItem.findMany({
      where: { imagePathname: { in: pathnames } },
      select: { imagePathname: true },
      distinct: ['imagePathname'],
    });
    return rows.map(row => row.imagePathname!);
  }

  async delete(id: string) {
    const result = await prisma.product.deleteMany({ where: { id } });
    return result.count > 0;
  }
}
