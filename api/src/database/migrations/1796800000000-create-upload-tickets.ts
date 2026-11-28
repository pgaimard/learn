import { MigrationInterface, QueryRunner } from 'typeorm';

// Billet d'envoi : il autorise l'envoi d'un seul fichier vers un cours, pendant quelques
// minutes. Seule l'empreinte de son jeton est conservée.
export class CreateUploadTickets1796800000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE upload_tickets (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        token_hash text NOT NULL UNIQUE,
        course_id integer NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
        kind text NOT NULL,
        file_name text NOT NULL,
        expires_at timestamptz NOT NULL,
        used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT upload_tickets_kind_check CHECK (kind IN ('source', 'image'))
      )
    `);
    await queryRunner.query(
      'CREATE INDEX upload_tickets_course_id_idx ON upload_tickets (course_id)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE upload_tickets');
  }
}
