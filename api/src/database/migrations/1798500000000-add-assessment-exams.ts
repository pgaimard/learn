import { MigrationInterface, QueryRunner } from 'typeorm';

// Examens : un test qui a une durée. Le temps d'une copie se compte en additionnant ses
// périodes : « elapsed_ms » pour celles qui sont finies, « resumed_at » pour le début de
// celle qui court (null en pause, et pour un entraînement).
export class AddAssessmentExams1798500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE assessments
        ADD COLUMN duration_minutes integer,
        ADD CONSTRAINT assessments_duration_check CHECK (duration_minutes > 0)
    `);
    await queryRunner.query(`
      ALTER TABLE assessment_papers
        ADD COLUMN elapsed_ms integer NOT NULL DEFAULT 0,
        ADD COLUMN resumed_at timestamptz,
        ADD CONSTRAINT assessment_papers_elapsed_check CHECK (elapsed_ms >= 0)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE assessment_papers
        DROP COLUMN resumed_at,
        DROP COLUMN elapsed_ms
    `);
    await queryRunner.query(
      'ALTER TABLE assessments DROP COLUMN duration_minutes',
    );
  }
}
