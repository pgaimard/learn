import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ContentNode } from '../../courses/content/content-node.js';
import { Assessment } from '../assessment.entity.js';

// Copie d'un test : un passage. Sans date de remise, c'est la copie en cours.
@Entity('assessment_papers')
export class Paper {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  @Column({ name: 'assessment_id', type: 'integer' })
  assessmentId!: number;

  @ManyToOne(() => Assessment)
  @JoinColumn({ name: 'assessment_id' })
  assessment?: Assessment;

  @CreateDateColumn({ name: 'started_at', type: 'timestamptz' })
  startedAt!: Date;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt!: Date | null;

  // Examen : temps des périodes finies, et début de celle qui court ; null en pause.
  @Column({ name: 'elapsed_ms', type: 'integer', default: 0 })
  elapsedMs!: number;

  @Column({ name: 'resumed_at', type: 'timestamptz', nullable: true })
  resumedAt!: Date | null;

  // Commentaire d'ensemble de l'IA, une fois la copie corrigée.
  @Column({ type: 'jsonb', nullable: true })
  comment!: ContentNode | null;
}
