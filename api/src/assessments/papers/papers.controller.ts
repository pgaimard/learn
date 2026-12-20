import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { SaveDraftDto } from '../../exercises/exercise.dto.js';
import { PaperReading, PapersService } from './papers.service.js';

// Un identifiant non numérique désigne une ressource qui n'existe pas.
const parseAssessmentId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce test n’existe pas.'),
});
const parsePaperId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Cette copie n’existe pas.'),
});

@Controller()
export class PapersController {
  constructor(private readonly papers: PapersService) {}

  @Post('assessments/:id/papers')
  start(
    @Param('id', parseAssessmentId) assessmentId: number,
  ): Promise<PaperReading> {
    return this.papers.start(assessmentId);
  }

  @Get('assessment-papers/:id')
  findOne(@Param('id', parsePaperId) id: number): Promise<PaperReading> {
    return this.papers.findOne(id);
  }

  @Put('assessment-papers/:id/answers/:key')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveAnswer(
    @Param('id', parsePaperId) id: number,
    @Param('key') key: string,
    @Body() input: SaveDraftDto,
  ): Promise<void> {
    return this.papers.saveAnswer(id, key, input);
  }

  @Post('assessment-papers/:id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Param('id', parsePaperId) id: number): Promise<PaperReading> {
    return this.papers.pause(id);
  }

  @Post('assessment-papers/:id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Param('id', parsePaperId) id: number): Promise<PaperReading> {
    return this.papers.resume(id);
  }

  @Post('assessment-papers/:id/submit')
  @HttpCode(HttpStatus.OK)
  submit(@Param('id', parsePaperId) id: number): Promise<PaperReading> {
    return this.papers.submit(id);
  }
}
