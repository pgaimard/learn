import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { collectFigures } from '../../courses/content/collect-figures.js';
import type { ContentNode } from '../../courses/content/content-node.js';
import { checkAnswer } from '../../exercises/check-answer.js';
import { UeService } from '../../ue/ue.service.js';
import { AssessmentReview } from './assessment-review.entity.js';

export type ReviewReading = Pick<AssessmentReview, 'content' | 'updatedAt'>;

// Bilan d'une UE, un au plus. L'IA l'écrit par le connecteur ; l'interface le montre.
@Injectable()
export class AssessmentReviewsService {
  constructor(
    @InjectRepository(AssessmentReview)
    private readonly reviews: Repository<AssessmentReview>,
    private readonly ueService: UeService,
  ) {}

  // null tant que l'UE n'a pas de bilan.
  async findByUe(ueCode: string): Promise<ReviewReading | null> {
    const ue = await this.ueService.findByCode(ueCode);
    const review = await this.reviews.findOneBy({ ueId: ue.id });
    return review && { content: review.content, updatedAt: review.updatedAt };
  }

  // Écrit le bilan, à la place de celui qu'a l'UE.
  async replace(ueCode: string, input: ContentNode): Promise<void> {
    const ue = await this.ueService.findByCode(ueCode);
    const content = checkAnswer(input);
    if (collectFigures(content).length > 0) {
      throw new BadRequestException('Un bilan ne contient pas d’image.');
    }
    await this.reviews.save({ ueId: ue.id, content, updatedAt: new Date() });
  }
}
