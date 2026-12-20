import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ContentNode } from '../../courses/content/content-node.js';
import { numericTransformer } from '../../database/numeric.transformer.js';
import type { QuizAnswers } from '../../exercises/exercise-attempt.entity.js';

// Réponse d'une copie à un exercice ou à un QCM, au même format que dans un cours.
@Entity('assessment_answers')
export class PaperAnswer {
  @PrimaryColumn({ name: 'paper_id', type: 'integer' })
  paperId!: number;

  // Clé de l'exercice ou du QCM dans le test.
  @PrimaryColumn({ name: 'part_key', type: 'text' })
  partKey!: string;

  // null : copie rendue sans réponse à cette partie.
  @Column({ type: 'jsonb', nullable: true })
  answer!: ContentNode | QuizAnswers | null;

  // Réponse rédigée, annotée par l'IA ; la réponse d'origine reste dans « answer ».
  @Column({ type: 'jsonb', nullable: true })
  correction!: ContentNode | null;

  // Points obtenus ; null tant que la réponse n'est pas notée.
  @Column({
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  score!: number | null;
}
