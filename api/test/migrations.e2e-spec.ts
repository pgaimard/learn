import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { createTestApp } from './create-test-app.js';
import { dropSchema } from './reset-database.js';

interface ColumnRow {
  column_name: string;
  data_type: string;
  is_nullable: string;
}

describe('Migrations', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    await dropSchema(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  function readUserColumns(): Promise<ColumnRow[]> {
    return dataSource.query<ColumnRow[]>(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_name = $1
       ORDER BY ordinal_position`,
      ['users'],
    );
  }

  async function readTableNames(): Promise<string[]> {
    const rows = await dataSource.query<{ table_name: string }[]>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    return rows.map((row) => row.table_name);
  }

  it('crée les tables sur une base vide', async () => {
    await dataSource.runMigrations();

    expect(await readTableNames()).toEqual([
      'ai_access_tokens',
      'assessment_answers',
      'assessment_images',
      'assessment_papers',
      'assessment_reviews',
      'assessments',
      'command_courses',
      'command_examples',
      'command_option_variants',
      'command_options',
      'command_ues',
      'command_variants',
      'commands',
      'course_images',
      'course_snapshots',
      'courses',
      'events',
      'exercise_attempts',
      'files',
      'folders',
      'migrations',
      'object_snapshots',
      'project_diagrams',
      'project_models',
      'project_note_images',
      'project_notes',
      'projects',
      'sessions',
      'tasks',
      'term_images',
      'terms',
      'tool_modes',
      'tool_ues',
      'tool_variants',
      'tools',
      'ues',
      'upload_tickets',
      'users',
    ]);
    expect(await readUserColumns()).toEqual([
      { column_name: 'id', data_type: 'integer', is_nullable: 'NO' },
      { column_name: 'username', data_type: 'text', is_nullable: 'NO' },
      { column_name: 'password_hash', data_type: 'text', is_nullable: 'NO' },
      {
        column_name: 'created_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
      },
    ]);
  });

  it('refuse deux utilisateurs de même identifiant', async () => {
    const insert = (): Promise<unknown> =>
      dataSource.query(
        'INSERT INTO users (username, password_hash) VALUES ($1, $2)',
        ['pierre', 'hash'],
      );

    await insert();

    await expect(insert()).rejects.toThrow(/unique/i);
  });

  it('s’annule proprement', async () => {
    for (let done = 0; done < dataSource.migrations.length; done++) {
      await dataSource.undoLastMigration();
    }

    expect(await readTableNames()).toEqual(['migrations']);
  });
});
