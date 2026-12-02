import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// Fichier déposé dans une UE ou dans un projet. Son contenu est sur disque ; « StoredFile » évite la
// confusion avec le type File de la plateforme.
@Entity('files')
export class StoredFile {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id!: number;

  // Propriétaire : une UE ou un projet, jamais les deux.
  @Column({ name: 'ue_id', type: 'integer', nullable: true })
  ueId!: number | null;

  @Column({ name: 'project_id', type: 'integer', nullable: true })
  projectId!: number | null;

  // Absent pour un fichier placé à la racine de son propriétaire.
  @Column({ name: 'folder_id', type: 'integer', nullable: true })
  folderId!: number | null;

  @Column({ type: 'text' })
  name!: string;

  // Nom du fichier sur disque : généré par l'API, jamais fourni par le client.
  @Column({ name: 'storage_name', type: 'text', unique: true, select: false })
  storageName!: string;

  // Type annoncé à l'envoi, gardé pour information : il ne sert jamais à servir le fichier.
  @Column({ name: 'mime_type', type: 'text' })
  mimeType!: string;

  @Column({ type: 'integer' })
  size!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
