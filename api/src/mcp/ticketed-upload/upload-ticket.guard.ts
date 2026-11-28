import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  RedeemedTicket,
  UploadTicketsService,
} from './upload-tickets.service.js';

// En-tête qui porte le jeton du billet : il ne figure pas dans l'adresse, que les
// journaux du reverse proxy gardent.
export const UPLOAD_TICKET_HEADER = 'X-Upload-Ticket';

export type TicketedRequest = Request & { uploadTicket: RedeemedTicket };

// Garde de la route d'envoi : la requête doit porter un billet valable, consommé ici,
// avant que le corps de la requête ne soit lu.
@Injectable()
export class UploadTicketGuard implements CanActivate {
  constructor(private readonly tickets: UploadTicketsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TicketedRequest>();
    const token = request.get(UPLOAD_TICKET_HEADER);
    const ticket = token ? await this.tickets.redeem(token) : null;
    if (!ticket) {
      throw new UnauthorizedException(
        'Billet d’envoi absent, expiré ou déjà utilisé : demandez-en un nouveau.',
      );
    }
    request.uploadTicket = ticket;
    return true;
  }
}
