import { MigrationInterface, QueryRunner } from 'typeorm';

// Images d'un test, et billets d'envoi vers un test : un billet vise un cours ou un test,
// jamais les deux ; un document source ne va que dans un cours.
export class CreateAssessmentImages1798100000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE assessment_images (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        assessment_id integer NOT NULL REFERENCES assessments (id) ON DELETE CASCADE,
        storage_name text NOT NULL UNIQUE,
        mime_type text NOT NULL,
        size integer NOT NULL,
        alt_text text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX assessment_images_assessment_id_idx ON assessment_images (assessment_id)',
    );
    await queryRunner.query(`
      ALTER TABLE upload_tickets
        ALTER COLUMN course_id DROP NOT NULL,
        ADD COLUMN assessment_id integer REFERENCES assessments (id) ON DELETE CASCADE,
        ADD CONSTRAINT upload_tickets_owner_check
          CHECK (num_nonnulls(course_id, assessment_id) = 1),
        ADD CONSTRAINT upload_tickets_source_check
          CHECK (kind = 'image' OR course_id IS NOT NULL)
    `);
    await queryRunner.query(
      'CREATE INDEX upload_tickets_assessment_id_idx ON upload_tickets (assessment_id)',
    );
  }

  // Un billet ne vaut que quelques minutes : ceux d'un test sont effacés.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DELETE FROM upload_tickets WHERE course_id IS NULL',
    );
    await queryRunner.query(`
      ALTER TABLE upload_tickets
        DROP CONSTRAINT upload_tickets_source_check,
        DROP CONSTRAINT upload_tickets_owner_check,
        DROP COLUMN assessment_id,
        ALTER COLUMN course_id SET NOT NULL
    `);
    await queryRunner.query('DROP TABLE assessment_images');
  }
}
