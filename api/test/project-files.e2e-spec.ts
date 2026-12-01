import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { FileSummary } from '../src/files/files.service.js';
import { FolderSummary } from '../src/files/folders/folders.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

describe('Pièces jointes d’un projet', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  const storageDirectory = join(process.env.UPLOADS_DIR ?? '', 'files');

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/projects').send({ name: 'Gestion de stock' });
    await client('post', '/api/projects').send({ name: 'Bibliothèque' });
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function createFolder(
    target: string,
    name: string,
    parentId: number | null = null,
  ): Promise<request.Response> {
    return client('post', `${target}/folders`).send({ name, parentId });
  }

  async function upload(
    target: string,
    name: string,
    folderId?: number,
  ): Promise<request.Response> {
    const sent = client('post', `${target}/files`);
    if (folderId !== undefined) {
      void sent.field('folderId', String(folderId));
    }
    return sent.attach('file', Buffer.from('contenu'), name);
  }

  function storedFiles(): string[] {
    return existsSync(storageDirectory) ? readdirSync(storageDirectory) : [];
  }

  it('refuse l’accès sans session', async () => {
    const server = app.getHttpServer();

    const folders = await request(server).get('/api/projects/1/folders');
    const files = await request(server).get('/api/projects/1/files');

    expect(folders.status).toBe(401);
    expect(files.status).toBe(401);
  });

  it('répond 404 pour un projet inconnu', async () => {
    const folders = await client('get', '/api/projects/99/folders');
    const files = await upload('/api/projects/99', 'perdu.txt');

    expect(folders.status).toBe(404);
    expect(files.status).toBe(404);
    expect(storedFiles()).toEqual([]);
  });

  it('crée un dossier et y dépose un fichier', async () => {
    const folder = await createFolder('/api/projects/1', 'Client');
    const file = await upload('/api/projects/1', 'cahier.txt', 1);

    expect(folder.status).toBe(201);
    expect(folder.body).toMatchObject({
      id: 1,
      name: 'Client',
      parentId: null,
    });
    expect(file.status).toBe(201);
    expect(file.body).toMatchObject({ name: 'cahier.txt', folderId: 1 });

    const listed = await client('get', '/api/projects/1/files?folder=1');
    expect((listed.body as FileSummary[]).map(({ name }) => name)).toEqual([
      'cahier.txt',
    ]);
    const served = await client('get', '/api/files/1/download');
    expect(served.status).toBe(200);
    expect(served.headers['content-disposition']).toContain('cahier.txt');
  });

  it('garde les mêmes noms dans deux projets et dans une UE', async () => {
    const other = await createFolder('/api/projects/2', 'Client');
    const inUe = await createFolder('/api/ues/UTC502', 'Client');
    const duplicate = await createFolder('/api/projects/1', 'client');

    expect(other.status).toBe(201);
    expect(inUe.status).toBe(201);
    expect(duplicate.status).toBe(409);
  });

  it('ne mélange pas les dossiers des projets et des UE', async () => {
    const project = await client('get', '/api/projects/1/folders');
    const ue = await client('get', '/api/ues/UTC502/folders');

    expect((project.body as FolderSummary[]).map(({ id }) => id)).toEqual([1]);
    expect((ue.body as FolderSummary[]).map(({ id }) => id)).toEqual([3]);
  });

  it('refuse un dossier d’un autre projet ou d’une UE', async () => {
    const intoOther = await upload('/api/projects/1', 'ailleurs.txt', 2);
    const intoUe = await createFolder('/api/projects/1', 'Sous-dossier', 3);
    const moved = await client('patch', '/api/files/1').send({ folderId: 3 });

    for (const response of [intoOther, intoUe, moved]) {
      expect(response.status).toBe(400);
      expect((response.body as ErrorResponse).messages).toEqual([
        'Ce dossier n’existe pas dans ce projet.',
      ]);
    }
  });

  it('déplace un fichier à la racine du projet', async () => {
    const moved = await client('patch', '/api/files/1').send({
      folderId: null,
    });

    expect(moved.status).toBe(200);
    const root = await client('get', '/api/projects/1/files');
    expect((root.body as FileSummary[]).map(({ name }) => name)).toEqual([
      'cahier.txt',
    ]);
  });

  it('supprime un projet avec ses dossiers, ses fichiers et leur contenu', async () => {
    await createFolder('/api/projects/1', 'Entretiens', 1);
    await upload('/api/projects/1', 'notes.txt', 1);
    await upload('/api/ues/UTC502', 'cours.txt');
    expect(storedFiles()).toHaveLength(3);

    const removed = await client('delete', '/api/projects/1');

    expect(removed.status).toBe(204);
    expect(storedFiles()).toHaveLength(1);
    const rows = await app.get(DataSource).query<{ count: number }[]>(
      `SELECT (SELECT count(*) FROM folders WHERE project_id = 1)::int
              + (SELECT count(*) FROM files WHERE project_id = 1)::int AS count`,
    );
    expect(rows[0].count).toBe(0);
  });

  it('refuse en base un dossier sans propriétaire ou à deux propriétaires', async () => {
    const dataSource = app.get(DataSource);

    await expect(
      dataSource.query("INSERT INTO folders (name) VALUES ('Orphelin')"),
    ).rejects.toThrow(/folders_single_owner_check/);
    await expect(
      dataSource.query(
        "INSERT INTO folders (name, ue_id, project_id) VALUES ('Double', 1, 2)",
      ),
    ).rejects.toThrow(/folders_single_owner_check/);
  });
});
