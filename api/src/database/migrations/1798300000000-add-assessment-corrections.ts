import { MigrationInterface, QueryRunner } from 'typeorm';

// Correction d'une copie par l'IA : chaque réponse rédigée, annotée, à côté de la réponse
// d'origine ; et un commentaire d'ensemble sur la copie.
export class AddAssessmentCorrections1798300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE assessment_answers ADD COLUMN correction jsonb',
    );
    await queryRunner.query(
      'ALTER TABLE assessment_papers ADD COLUMN comment jsonb',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE assessment_papers DROP COLUMN comment',
    );
    await queryRunner.query(
      'ALTER TABLE assessment_answers DROP COLUMN correction',
    );
  }
}
