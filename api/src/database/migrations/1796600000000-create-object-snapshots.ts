import { MigrationInterface, QueryRunner } from 'typeorm';

// Instantané d'un terme, d'un outil ou d'une commande : son état complet juste avant une
// écriture qui ne vient pas de l'éditeur. Un état absent inscrit une création par l'IA.
export class CreateObjectSnapshots1796600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE object_snapshots (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        object_type text NOT NULL,
        object_id integer NOT NULL,
        origin text NOT NULL,
        label text NOT NULL,
        state jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT object_snapshots_type_check
          CHECK (object_type IN ('term', 'tool', 'command')),
        CONSTRAINT object_snapshots_origin_check
          CHECK (origin IN ('ai', 'package', 'restore'))
      )
    `);
    await queryRunner.query(
      'CREATE INDEX object_snapshots_object_idx ON object_snapshots (object_type, object_id, id DESC)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE object_snapshots');
  }
}
