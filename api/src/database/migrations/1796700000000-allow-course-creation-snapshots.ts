import { MigrationInterface, QueryRunner } from 'typeorm';

// La création d'un cours par l'IA est inscrite dans ses versions sans état antérieur :
// un instantané sans contenu.
export class AllowCourseCreationSnapshots1796700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE course_snapshots ALTER COLUMN content DROP NOT NULL',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DELETE FROM course_snapshots WHERE content IS NULL',
    );
    await queryRunner.query(
      'ALTER TABLE course_snapshots ALTER COLUMN content SET NOT NULL',
    );
  }
}
