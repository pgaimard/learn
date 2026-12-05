import { MigrationInterface, QueryRunner } from 'typeorm';

// Les documents d'un projet ont eux aussi leurs instantanés, pris avant une écriture de
// l'IA ou une restauration.
export class AllowProjectNoteSnapshots1797600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE object_snapshots DROP CONSTRAINT object_snapshots_type_check',
    );
    await queryRunner.query(
      `ALTER TABLE object_snapshots ADD CONSTRAINT object_snapshots_type_check
         CHECK (object_type IN ('term', 'tool', 'command', 'project_note'))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM object_snapshots WHERE object_type = 'project_note'",
    );
    await queryRunner.query(
      'ALTER TABLE object_snapshots DROP CONSTRAINT object_snapshots_type_check',
    );
    await queryRunner.query(
      `ALTER TABLE object_snapshots ADD CONSTRAINT object_snapshots_type_check
         CHECK (object_type IN ('term', 'tool', 'command'))`,
    );
  }
}
