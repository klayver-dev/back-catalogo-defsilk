import type { NextFunction, Request, Response } from 'express';
import { CategoryService } from '../services/category.service.ts';

export class CategoryController {
  constructor(private categoryService: CategoryService = new CategoryService()) {}

  async list(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.categoryService.list());
    } catch (error) {
      return next(error);
    }
  }

  async listAdmin(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.categoryService.listWithCounts());
    } catch (error) {
      return next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(201).json(await this.categoryService.create(req.body));
    } catch (error) {
      return next(error);
    }
  }

  async rename(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.categoryService.rename(req.params.id, req.body));
    } catch (error) {
      return next(error);
    }
  }

  async reorder(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.categoryService.reorder(req.body));
    } catch (error) {
      return next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      await this.categoryService.delete(req.params.id);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  }
}
