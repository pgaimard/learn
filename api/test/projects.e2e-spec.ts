import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { Project } from '../src/projects/project.entity.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

describe('Projets', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get('/api/projects');

    expect(response.status).toBe(401);
  });

  it('crée un projet', async () => {
    const response = await client('post', '/api/projects').send({
      name: '  Gestion de stock ',
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: 1,
      name: 'Gestion de stock',
      description: '',
      archivedAt: null,
    });
  });

  it('refuse une entrée invalide avec des messages en français', async () => {
    const response = await client('post', '/api/projects').send({
      name: ' ',
      inconnu: true,
    });

    expect(response.status).toBe(400);
    expect((response.body as ErrorResponse).messages).toContain(
      'Le nom est requis.',
    );
  });

  it('liste les projets par ordre alphabétique, sans tenir compte de la casse', async () => {
    await client('post', '/api/projects').send({
      name: 'bibliothèque',
      description: 'Prêts et retours',
    });

    const response = await client('get', '/api/projects');

    expect(response.status).toBe(200);
    expect((response.body as Project[]).map((project) => project.name)).toEqual(
      ['bibliothèque', 'Gestion de stock'],
    );
  });

  it('modifie un projet sans toucher aux champs absents', async () => {
    const response = await client('patch', '/api/projects/2').send({
      name: 'Bibliothèque',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: 'Bibliothèque',
      description: 'Prêts et retours',
      archivedAt: null,
    });
  });

  it('archive un projet, puis le rétablit', async () => {
    const archived = await client('patch', '/api/projects/2').send({
      archived: true,
    });
    const again = await client('patch', '/api/projects/2').send({
      archived: true,
    });
    const restored = await client('patch', '/api/projects/2').send({
      archived: false,
    });

    const { archivedAt } = archived.body as { archivedAt: string | null };
    expect(archivedAt).not.toBeNull();
    expect((again.body as { archivedAt: string }).archivedAt).toBe(archivedAt);
    expect((restored.body as Project).archivedAt).toBeNull();
  });

  it('répond 404 pour un projet inconnu', async () => {
    const unknown = await client('get', '/api/projects/99');
    const malformed = await client('patch', '/api/projects/abc').send({
      name: 'Autre',
    });

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect((unknown.body as ErrorResponse).messages).toEqual([
      'Ce projet n’existe pas.',
    ]);
  });

  it('supprime un projet', async () => {
    const removed = await client('delete', '/api/projects/1');
    const listed = await client('get', '/api/projects');

    expect(removed.status).toBe(204);
    expect((listed.body as Project[]).map((project) => project.id)).toEqual([
      2,
    ]);
  });
});
