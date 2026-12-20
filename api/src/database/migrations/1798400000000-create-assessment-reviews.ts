import { MigrationInterface, QueryRunner } from 'typeorm';

// Bilan d'une UE, écrit par l'IA d'après les copies corrigées : un au plus par UE.
export class CreateAssessmentReviews1798400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE assessment_reviews (
        ue_id integer PRIMARY KEY REFERENCES ues (id) ON DELETE CASCADE,
        content jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE assessment_reviews');
  }
}
