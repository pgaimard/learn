import { MigrationInterface, QueryRunner } from 'typeorm';

// Correction d'une réponse validée : la réponse, annotée de blocs de correction et
// d'erreurs soulignées ou surlignées. La réponse d'origine reste à part, intacte.
export class AddExerciseAttemptCorrection1797900000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE exercise_attempts
         ADD COLUMN correction jsonb,
         ADD CONSTRAINT exercise_attempts_correction_check
           CHECK (
             correction IS NULL
             OR (kind = 'exercise' AND submitted_at IS NOT NULL)
           )`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE exercise_attempts DROP COLUMN correction',
    );
  }
}
