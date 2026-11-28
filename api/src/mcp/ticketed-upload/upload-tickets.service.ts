import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { Repository } from 'typeorm';
import { CoursesService } from '../../courses/courses.service.js';
import { UploadKind, UploadTicket } from './upload-ticket.entity.js';

const TOKEN_PREFIX = 'envoi_';
const LIFETIME_MS = 10 * 60 * 1000;

export interface IssuedTicket {
  token: string;
  expiresAt: Date;
}

// Ce qu'un billet valide autorise.
export type RedeemedTicket = Pick<
  UploadTicket,
  'courseId' | 'kind' | 'fileName' | 'altText'
>;

// Ce qu'un billet annonce : la nature du fichier, son nom, et le texte alternatif d'une image.
export type TicketRequest = Pick<UploadTicket, 'kind' | 'fileName' | 'altText'>;

// Le jeton est tiré au hasard sur 256 bits : une empreinte simple suffit.
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class UploadTicketsService {
  constructor(
    @InjectRepository(UploadTicket)
    private readonly tickets: Repository<UploadTicket>,
    private readonly coursesService: CoursesService,
  ) {}

  // Crée un billet pour ce cours et rend son jeton : c'est la seule fois où il est
  // lisible. Les billets expirés ou déjà utilisés sont effacés au passage.
  async issue(courseId: number, request: TicketRequest): Promise<IssuedTicket> {
    await this.coursesService.findById(courseId);
    await this.tickets
      .createQueryBuilder()
      .delete()
      .where('expires_at < now() OR used_at IS NOT NULL')
      .execute();
    const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + LIFETIME_MS);
    await this.tickets.insert({
      tokenHash: hashToken(token),
      courseId,
      ...request,
      expiresAt,
    });
    return { token, expiresAt };
  }

  // Consomme le billet de ce jeton s'il est encore valable : il ne sert qu'une fois, que
  // l'envoi aboutisse ou non. null s'il n'existe pas, a expiré ou a déjà servi.
  async redeem(token: string): Promise<RedeemedTicket | null> {
    const result = await this.tickets
      .createQueryBuilder()
      .update()
      .set({ usedAt: () => 'now()' })
      .where('token_hash = :hash', { hash: hashToken(token) })
      .andWhere('used_at IS NULL')
      .andWhere('expires_at > now()')
      .returning(['courseId', 'kind', 'fileName', 'altText'])
      .execute();
    const [row] = result.raw as {
      course_id: number;
      kind: UploadKind;
      file_name: string;
      alt_text: string | null;
    }[];
    return row
      ? {
          courseId: row.course_id,
          kind: row.kind,
          fileName: row.file_name,
          altText: row.alt_text,
        }
      : null;
  }
}
