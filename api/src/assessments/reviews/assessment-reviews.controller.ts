import { Controller, Get, Param } from '@nestjs/common';
import {
  AssessmentReviewsService,
  ReviewReading,
} from './assessment-reviews.service.js';

@Controller()
export class AssessmentReviewsController {
  constructor(private readonly reviews: AssessmentReviewsService) {}

  // null tant que l'UE n'a pas de bilan.
  @Get('ues/:code/assessment-review')
  findOne(@Param('code') code: string): Promise<ReviewReading | null> {
    return this.reviews.findByUe(code);
  }
}
