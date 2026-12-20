import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('assessment_images')
export class AssessmentImage {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  @Column({ name: 'assessment_id', type: 'integer' })
  assessmentId!: number;

  // Nom du fichier sur disque : généré par l'API, jamais fourni par le client.
  @Column({ name: 'storage_name', type: 'text', unique: true })
  storageName!: string;

  @Column({ name: 'mime_type', type: 'text' })
  mimeType!: string;

  @Column({ type: 'integer' })
  size!: number;

  @Column({ name: 'alt_text', type: 'text', default: '' })
  altText!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
