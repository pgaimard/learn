import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProjectModels1797500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Un modèle de données au plus par projet : le projet en est la clé.
    await queryRunner.query(`
      CREATE TABLE project_models (
        project_id integer PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
        model jsonb NOT NULL,
        revision integer NOT NULL DEFAULT 1,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE project_models');
  }
}
