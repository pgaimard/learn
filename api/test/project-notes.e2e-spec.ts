import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import {
  ProjectNoteSummary,
  ProjectNoteWithProject,
} from '../src/projects/notes/project-notes.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Le client gère trois entrepôts.' }],
    },
  ],
};

describe('Notes de projet', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/projects').send({ name: 'Gestion de stock' });
    await client('post', '/api/projects').send({ name: 'Bibliothèque' });
  });

  afterAll(async () => {
    await app.close();
  });

  async function titles(projectId: number): Promise<string[]> {
    const response = await client('get', `/api/projects/${projectId}/notes`);
    return (response.body as ProjectNoteSummary[]).map((note) => note.title);
  }

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/projects/1/notes',
    );

    expect(response.status).toBe(401);
  });

  it('crée une note vide, à la suite des autres', async () => {
    const first = await client('post', '/api/projects/1/notes').send({
      title: ' Entretien du 12 ',
    });
    const second = await client('post', '/api/projects/1/notes').send({
      title: 'Règles de gestion',
    });

    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      id: 1,
      title: 'Entretien du 12',
      position: 1,
      revision: 1,
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
      project: { id: 1, name: 'Gestion de stock' },
    });
    expect((second.body as ProjectNoteWithProject).position).toBe(2);
  });

  it('refuse un document sans titre ou dans un projet inconnu', async () => {
    const untitled = await client('post', '/api/projects/1/notes').send({
      title: ' ',
    });
    const orphan = await client('post', '/api/projects/99/notes').send({
      title: 'Perdue',
    });

    expect(untitled.status).toBe(400);
    expect((untitled.body as ErrorResponse).messages).toContain(
      'Le titre est requis.',
    );
    expect(orphan.status).toBe(404);
  });

  it('enregistre le contenu et augmente la révision', async () => {
    const response = await client('patch', '/api/project-notes/1').send({
      content: CONTENT,
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      title: 'Entretien du 12',
      revision: 2,
      content: CONTENT,
    });
    expect(response.body).not.toHaveProperty('plainText');
  });

  it('refuse un contenu hors de la liste blanche', async () => {
    const response = await client('patch', '/api/project-notes/1').send({
      content: { type: 'doc', content: [{ type: 'script' }] },
    });

    expect(response.status).toBe(400);
  });

  it('liste les notes d’un projet avec le début de leur texte', async () => {
    const response = await client('get', '/api/projects/1/notes');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject([
      {
        id: 1,
        title: 'Entretien du 12',
        excerpt: 'Le client gère trois entrepôts.',
      },
      { id: 2, title: 'Règles de gestion', excerpt: '' },
    ]);
    expect(await titles(2)).toEqual([]);
  });

  it('réordonne les notes d’un projet', async () => {
    const response = await client('put', '/api/projects/1/notes/order').send({
      ids: [2, 1],
    });

    expect(response.status).toBe(200);
    expect(await titles(1)).toEqual(['Règles de gestion', 'Entretien du 12']);
  });

  it('refuse un ordre incomplet ou qui cite une note d’un autre projet', async () => {
    await client('post', '/api/projects/2/notes').send({ title: 'Ailleurs' });

    const incomplete = await client('put', '/api/projects/1/notes/order').send({
      ids: [1],
    });
    const foreign = await client('put', '/api/projects/1/notes/order').send({
      ids: [1, 3],
    });

    expect(incomplete.status).toBe(400);
    expect(foreign.status).toBe(400);
    expect((foreign.body as ErrorResponse).messages).toEqual([
      'L’ordre doit contenir tous les documents du projet, une fois chacun.',
    ]);
  });

  it('répond 404 pour une note inconnue', async () => {
    const response = await client('get', '/api/project-notes/99');

    expect(response.status).toBe(404);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Ce document n’existe pas.',
    ]);
  });

  it('supprime une note', async () => {
    const response = await client('delete', '/api/project-notes/2');

    expect(response.status).toBe(204);
    expect(await titles(1)).toEqual(['Entretien du 12']);
  });

  it('supprime les notes d’un projet avec lui', async () => {
    await client('delete', '/api/projects/1');

    const response = await client('get', '/api/project-notes/1');

    expect(response.status).toBe(404);
  });
});
