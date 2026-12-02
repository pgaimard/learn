import { MigrationInterface, QueryRunner } from 'typeorm';

// Dossiers et fichiers d'un projet : ils appartiennent à une UE ou à un projet, jamais
// aux deux. L'unicité des noms entre frères tient compte du propriétaire.
const TABLES = [
  { table: 'folders', parent: 'parent_id' },
  { table: 'files', parent: 'folder_id' },
];

export class AddProjectFiles1797300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, parent } of TABLES) {
      await queryRunner.query(
        `ALTER TABLE ${table} ALTER COLUMN ue_id DROP NOT NULL`,
      );
      await queryRunner.query(`
        ALTER TABLE ${table}
          ADD COLUMN project_id integer REFERENCES projects (id) ON DELETE RESTRICT,
          ADD CONSTRAINT ${table}_single_owner_check
            CHECK (num_nonnulls(ue_id, project_id) = 1)
      `);
      await queryRunner.query(
        `CREATE INDEX ${table}_project_id_idx ON ${table} (project_id)`,
      );
      await queryRunner.query(`DROP INDEX ${table}_sibling_name_key`);
      await queryRunner.query(`
        CREATE UNIQUE INDEX ${table}_sibling_name_key
          ON ${table} (ue_id, project_id, ${parent}, lower(name)) NULLS NOT DISTINCT
      `);
    }
  }

  // Les fichiers des projets ne peuvent pas être gardés sans leur propriétaire : leurs
  // lignes sont supprimées, leur contenu reste sur disque.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DELETE FROM files WHERE project_id IS NOT NULL');
    await queryRunner.query('DELETE FROM folders WHERE project_id IS NOT NULL');
    for (const { table, parent } of TABLES) {
      await queryRunner.query(`DROP INDEX ${table}_sibling_name_key`);
      await queryRunner.query(`
        ALTER TABLE ${table}
          DROP CONSTRAINT ${table}_single_owner_check,
          DROP COLUMN project_id
      `);
      await queryRunner.query(
        `ALTER TABLE ${table} ALTER COLUMN ue_id SET NOT NULL`,
      );
      await queryRunner.query(`
        CREATE UNIQUE INDEX ${table}_sibling_name_key
          ON ${table} (ue_id, ${parent}, lower(name)) NULLS NOT DISTINCT
      `);
    }
  }
}
