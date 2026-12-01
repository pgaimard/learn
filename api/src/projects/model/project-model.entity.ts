import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { DataModel } from './data-model.js';

// Modèle de données d'un projet : un seul par projet, créé à sa première écriture.
@Entity('project_models')
export class ProjectModel {
  @PrimaryColumn({ name: 'project_id', type: 'integer' })
  projectId!: number;

  @Column({ type: 'jsonb' })
  model!: DataModel;

  // Augmenté à chaque enregistrement.
  @Column({ type: 'integer', default: 1 })
  revision!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
