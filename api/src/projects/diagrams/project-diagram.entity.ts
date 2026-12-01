import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Diagram } from '../../diagrams/diagram.js';

// Schéma libre d'un projet (architecture, déploiement…), au format des schémas de cours.
@Entity('project_diagrams')
export class ProjectDiagram {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  @Column({ name: 'project_id', type: 'integer' })
  projectId!: number;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'jsonb' })
  diagram!: Diagram;

  // Textes du schéma, pour la recherche.
  @Column({ name: 'plain_text', type: 'text', select: false })
  plainText!: string;

  // Augmenté à chaque enregistrement.
  @Column({ type: 'integer', default: 1 })
  revision!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
