import { MigrationInterface, QueryRunner } from 'typeorm';

// Le modèle de données d'un projet a lui aussi ses instantanés, pris avant une écriture de
// l'IA ou une restauration. L'objet désigné est le projet.
export class AllowProjectModelSnapshots1797700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE object_snapshots DROP CONSTRAINT object_snapshots_type_check',
    );
    await queryRunner.query(
      `ALTER TABLE object_snapshots ADD CONSTRAINT object_snapshots_type_check
         CHECK (object_type IN
           ('term', 'tool', 'command', 'project_note', 'project_model'))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM object_snapshots WHERE object_type = 'project_model'",
    );
    await queryRunner.query(
      'ALTER TABLE object_snapshots DROP CONSTRAINT object_snapshots_type_check',
    );
    await queryRunner.query(
      `ALTER TABLE object_snapshots ADD CONSTRAINT object_snapshots_type_check
         CHECK (object_type IN ('term', 'tool', 'command', 'project_note'))`,
    );
  }
}
