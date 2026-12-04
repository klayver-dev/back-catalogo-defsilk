import type { NextFunction, Request, Response } from 'express';
import { QuoteService } from '../services/quote.service.ts';

type Handler = (req: Request) => Promise<unknown>;

export class QuoteController {
  constructor(private quoteService: QuoteService = new QuoteService()) {}

  /** Responde com o resultado do serviço (204 quando não há corpo). */
  private respond(handler: Handler, status = 200) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await handler(req);
        return result === undefined ? res.status(204).send() : res.status(status).json(result);
      } catch (error) {
        return next(error);
      }
    };
  }

  /* Administração */
  list = this.respond(() => this.quoteService.list());
  get = this.respond(req => this.quoteService.get(req.params.id));
  create = this.respond(req => this.quoteService.create(req.body), 201);
  updateDraft = this.respond(req => this.quoteService.updateDraft(req.params.id, req.body));
  publish = this.respond(req => this.quoteService.publish(req.params.id));
  createVersion = this.respond(req => this.quoteService.createVersion(req.params.id), 201);
  discardDraft = this.respond(req => this.quoteService.discardDraft(req.params.id));
  duplicate = this.respond(req => this.quoteService.duplicate(req.params.id), 201);
  delete = this.respond(req => this.quoteService.delete(req.params.id));

  /* Link público */
  getPublic = this.respond(req => this.quoteService.getPublic(req.params.token));
  registerView = this.respond(req => this.quoteService.registerView(req.params.token, req.body));
  accept = this.respond(req => this.quoteService.accept(req.params.token, req.body));
  reject = this.respond(req => this.quoteService.reject(req.params.token, req.body));
}
