import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// Ce qu'un billet laisse envoyer : un document source, rangé dans le dossier du cours, ou
// une image du cours ou du test.
export const UPLOAD_KINDS = ['source', 'image'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

// Billet d'envoi demandé par l'IA : un seul fichier, vers un cours ou un test, pendant quelques minutes.
@Entity('upload_tickets')
export class UploadTicket {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  // Empreinte SHA-256 du jeton : le jeton lui-même n'est jamais enregistré.
  @Column({ name: 'token_hash', type: 'text', unique: true })
  tokenHash!: string;

  // Le billet vise un cours ou un test : l'autre est null.
  @Column({ name: 'course_id', type: 'integer', nullable: true })
  courseId!: number | null;

  @Column({ name: 'assessment_id', type: 'integer', nullable: true })
  assessmentId!: number | null;

  @Column({ type: 'text' })
  kind!: UploadKind;

  // Nom annoncé à la demande du billet : celui du fichier envoyé ne compte pas.
  @Column({ name: 'file_name', type: 'text' })
  fileName!: string;

  // Texte alternatif d'une image ; null pour un document source.
  @Column({ name: 'alt_text', type: 'text', nullable: true })
  altText!: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
