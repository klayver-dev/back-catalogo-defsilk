import type { NextFunction, Request, Response } from 'express';
import { ProductService, type ProductFiles } from '../services/product.service.ts';

function extractFiles(req: Request): ProductFiles {
  const files = (req.files ?? {}) as Record<string, Express.Multer.File[] | undefined>;
  return { images: files.images ?? [], video: files.video?.[0] };
}

export class ProductController {
  constructor(private productService: ProductService = new ProductService()) {}

  async listPublic(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.listPublic());
    } catch (error) {
      return next(error);
    }
  }

  async getPublic(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.getPublic(req.params.id));
    } catch (error) {
      return next(error);
    }
  }

  async listAdmin(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.listAdmin());
    } catch (error) {
      return next(error);
    }
  }

  async getAdmin(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.getAdmin(req.params.id));
    } catch (error) {
      return next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await this.productService.create(req.body?.data, extractFiles(req));
      return res.status(201).json(product);
    } catch (error) {
      return next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await this.productService.update(req.params.id, req.body?.data, extractFiles(req));
      return res.status(200).json(product);
    } catch (error) {
      return next(error);
    }
  }

  async setVisibility(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.setVisibility(req.params.id, req.body));
    } catch (error) {
      return next(error);
    }
  }

  async cleanupMedia(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.productService.cleanupOrphanMedia());
    } catch (error) {
      return next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      await this.productService.delete(req.params.id);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  }
}
