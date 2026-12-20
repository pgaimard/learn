import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ContentNode } from '../../courses/content/content-node.js';

// Bilan d'une UE : ce qui est fragile, et les notions à retravailler.
@Entity('assessment_reviews')
export class AssessmentReview {
  @PrimaryColumn({ name: 'ue_id', type: 'integer' })
  ueId!: number;

  @Column({ type: 'jsonb' })
  content!: ContentNode;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
