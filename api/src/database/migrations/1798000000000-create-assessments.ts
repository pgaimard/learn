import { MigrationInterface, QueryRunner } from 'typeorm';

// Tests d'une UE : une suite de QCM et d'exercices, avec les points de chacun, désigné par
// sa clé. Un test vient d'être créé sans contenu tant que celui-ci n'est pas posé.
export class CreateAssessments1798000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE assessments (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        ue_id integer NOT NULL REFERENCES ues (id) ON DELETE RESTRICT,
        title text NOT NULL,
        content jsonb,
        points jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT assessments_content_check
          CHECK ((content IS NULL) = (points IS NULL))
      )
    `);
    await queryRunner.query(
      'CREATE INDEX assessments_ue_id_idx ON assessments (ue_id, created_at DESC)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE assessments');
  }
}
