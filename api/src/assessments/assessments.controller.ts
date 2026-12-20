import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import {
  AssessmentDetails,
  AssessmentsService,
  AssessmentSummary,
} from './assessments.service.js';

// Un identifiant non numérique désigne une ressource qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce test n’existe pas.'),
});

// Un test se crée par le connecteur de l'IA : ici, il se liste, se lit et se supprime.
@Controller()
export class AssessmentsController {
  constructor(private readonly assessments: AssessmentsService) {}

  @Get('ues/:code/assessments')
  findAll(@Param('code') code: string): Promise<AssessmentSummary[]> {
    return this.assessments.findAllByUe(code);
  }

  @Get('assessments/:id')
  findOne(@Param('id', parseId) id: number): Promise<AssessmentDetails> {
    return this.assessments.findDetails(id);
  }

  @Delete('assessments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.assessments.remove(id);
  }
}
