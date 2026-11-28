import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ObjectSnapshotSummary } from '../snapshots/object-snapshots.service.js';
import { Term } from './term.entity.js';
import { TermsService } from './terms.service.js';

// Un identifiant non numérique désigne une version qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () =>
    new NotFoundException('Cette version du terme n’existe pas.'),
});

@Controller('terms/:termId/snapshots')
export class TermSnapshotsController {
  constructor(private readonly termsService: TermsService) {}

  @Get()
  findAll(
    @Param('termId', parseId) termId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.termsService.listSnapshots(termId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('termId', parseId) termId: number,
    @Param('id', parseId) id: number,
  ): Promise<Term> {
    return this.termsService.restoreSnapshot(termId, id);
  }
}
