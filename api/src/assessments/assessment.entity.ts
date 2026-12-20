import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { ContentNode } from '../courses/content/content-node.js';
import { Ue } from '../ue/ue.entity.js';

// Test d'une UE. L'interface l'appelle « test » ; le code dit « assessment », pour ne pas le
// confondre avec les tests du code.
@Entity('assessments')
export class Assessment {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  @Column({ name: 'ue_id', type: 'integer' })
  ueId!: number;

  @ManyToOne(() => Ue)
  @JoinColumn({ name: 'ue_id' })
  ue?: Ue;

  @Column({ type: 'text' })
  title!: string;

  // Même format que les exercices d'un cours ; null tant que le contenu n'est pas posé.
  @Column({ type: 'jsonb', nullable: true })
  content!: ContentNode | null;

  // Points de chaque QCM et de chaque exercice, par clé ; null avec le contenu.
  @Column({ type: 'jsonb', nullable: true })
  points!: Record<string, number> | null;

  // Durée d'un examen ; null pour un entraînement, sans limite de temps.
  @Column({ name: 'duration_minutes', type: 'integer', nullable: true })
  durationMinutes!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
