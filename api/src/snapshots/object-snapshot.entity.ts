import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { SnapshotOrigin } from '../courses/snapshots/course-snapshot.entity.js';

// Objets, autres que les cours, dont l'état est gardé avant une écriture.
export const SNAPSHOT_OBJECT_TYPES = [
  'term',
  'tool',
  'command',
  'project_note',
  'project_model',
  'project_diagram',
] as const;
export type SnapshotObjectType = (typeof SNAPSHOT_OBJECT_TYPES)[number];

// Instantané d'un terme, d'un outil, d'une commande, d'un document de projet, du modèle de
// données d'un projet ou d'un de ses schémas : son état complet juste avant une écriture
// qui ne vient pas de l'éditeur. Les cours ont leur propre table.
@Entity('object_snapshots')
export class ObjectSnapshot {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  @Column({ name: 'object_type', type: 'text' })
  objectType!: SnapshotObjectType;

  @Column({ name: 'object_id', type: 'integer' })
  objectId!: number;

  @Column({ type: 'text' })
  origin!: SnapshotOrigin;

  // Nom de l'objet au moment de l'instantané, pour la liste des versions.
  @Column({ type: 'text' })
  label!: string;

  // État d'avant l'écriture ; null : l'objet vient d'être créé par l'IA, il n'y avait rien.
  @Column({ type: 'jsonb', nullable: true })
  state!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
