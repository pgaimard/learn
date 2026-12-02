import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProjectNoteImages1797200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE project_note_images (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        note_id integer NOT NULL REFERENCES project_notes (id) ON DELETE CASCADE,
        storage_name text NOT NULL UNIQUE,
        mime_type text NOT NULL,
        size integer NOT NULL,
        alt_text text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX project_note_images_note_id_idx ON project_note_images (note_id)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE project_note_images');
  }
}
