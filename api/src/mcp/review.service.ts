import { Injectable } from '@nestjs/common';
import { AssessmentReviewsService } from '../assessments/reviews/assessment-reviews.service.js';
import { contentToMarkdown } from '../courses/content/content-to-markdown.js';
import { blocksOf } from './course-writer.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

// Bilan d'une UE, lu et écrit par l'IA en Markdown.
@Injectable()
export class ReviewService {
  constructor(private readonly reviews: AssessmentReviewsService) {}

  async read(ue: string): Promise<MarkdownReading> {
    const review = await this.reviews.findByUe(ue);
    return {
      about: { ue, updatedAt: review?.updatedAt.toISOString() ?? null },
      markdown: review
        ? contentToMarkdown(review.content).markdown
        : 'Cette UE n’a pas encore de bilan.',
    };
  }

  async write(ue: string, markdown: string): Promise<MarkdownReading> {
    await this.reviews.replace(ue, {
      type: 'doc',
      content: blocksOf(markdown),
    });
    return this.read(ue);
  }
}
