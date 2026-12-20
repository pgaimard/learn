import { MigrationInterface, QueryRunner } from 'typeorm';

// Copies d'un test, et leurs réponses. Sans date de remise, c'est la copie en cours : une au
// plus par test. Une réponse est désignée par la clé de son exercice ou de son QCM.
export class CreateAssessmentPapers1798200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE assessment_papers (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        assessment_id integer NOT NULL REFERENCES assessments (id) ON DELETE CASCADE,
        started_at timestamptz NOT NULL DEFAULT now(),
        submitted_at timestamptz
      )
    `);
    await queryRunner.query(
      'CREATE INDEX assessment_papers_assessment_id_idx ON assessment_papers (assessment_id, started_at DESC)',
    );
    await queryRunner.query(`
      CREATE UNIQUE INDEX assessment_papers_open_key
        ON assessment_papers (assessment_id)
        WHERE submitted_at IS NULL
    `);
    await queryRunner.query(`
      CREATE TABLE assessment_answers (
        paper_id integer NOT NULL REFERENCES assessment_papers (id) ON DELETE CASCADE,
        part_key text NOT NULL,
        answer jsonb,
        score numeric(5, 2),
        PRIMARY KEY (paper_id, part_key),
        CONSTRAINT assessment_answers_score_check CHECK (score >= 0)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE assessment_answers');
    await queryRunner.query('DROP TABLE assessment_papers');
  }
}
