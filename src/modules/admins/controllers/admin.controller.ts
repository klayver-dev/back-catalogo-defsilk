import type { NextFunction, Request, Response } from 'express';
import { AdminService } from '../services/admin.service.ts';

export class AdminController {
  constructor(private adminService: AdminService = new AdminService()) {}

  async list(_req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(200).json(await this.adminService.list());
    } catch (error) {
      return next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      return res.status(201).json(await this.adminService.create(req.body));
    } catch (error) {
      return next(error);
    }
  }
}
