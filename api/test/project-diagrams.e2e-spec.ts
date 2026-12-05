import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { ProjectDiagram } from '../src/projects/diagrams/project-diagram.entity.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const DIAGRAM = {
  version: 1,
  mode: 'free',
  nodes: [
    {
      id: 'api',
      shape: 'rectangle',
      x: 0,
      y: 0,
      width: 120,
      height: 60,
      text: 'Serveur applicatif',
    },
  ],
  edges: [],
};

describe('Schémas de projet', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/projects').send({ name: 'Gestion de stock' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/projects/1/diagrams',
    );

    expect(response.status).toBe(401);
  });

  it('crée un schéma vide', async () => {
    const response = await client('post', '/api/projects/1/diagrams').send({
      name: ' Déploiement ',
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: 1,
      name: 'Déploiement',
      revision: 1,
      diagram: { version: 1, mode: 'free', nodes: [], edges: [] },
      project: { id: 1, name: 'Gestion de stock' },
    });
  });

  it('refuse un schéma sans nom ou dans un projet inconnu', async () => {
    const unnamed = await client('post', '/api/projects/1/diagrams').send({
      name: ' ',
    });
    const orphan = await client('post', '/api/projects/99/diagrams').send({
      name: 'Perdu',
    });

    expect(unnamed.status).toBe(400);
    expect((unnamed.body as ErrorResponse).messages).toContain(
      'Le nom est requis.',
    );
    expect(orphan.status).toBe(404);
  });

  it('enregistre le dessin et augmente la révision', async () => {
    const response = await client('patch', '/api/project-diagrams/1').send({
      diagram: DIAGRAM,
      revision: 1,
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ revision: 2, diagram: DIAGRAM });
    expect(response.body).not.toHaveProperty('plainText');
    const rows = await app
      .get(DataSource)
      .query<{ plain_text: string }[]>(
        'SELECT plain_text FROM project_diagrams',
      );
    expect(rows[0].plain_text).toContain('Serveur applicatif');
  });

  it('refuse un enregistrement fait sur une révision dépassée', async () => {
    const response = await client('patch', '/api/project-diagrams/1').send({
      diagram: DIAGRAM,
      revision: 1,
    });

    expect(response.status).toBe(409);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Ce schéma a changé depuis son ouverture : rechargez-le avant de le modifier.',
    ]);
  });

  it('refuse un dessin hors du format', async () => {
    const response = await client('patch', '/api/project-diagrams/1').send({
      diagram: { ...DIAGRAM, nodes: [{ id: 'x', shape: 'script' }] },
    });

    expect(response.status).toBe(400);
  });

  it('renomme un schéma sans toucher à son dessin', async () => {
    const response = await client('patch', '/api/project-diagrams/1').send({
      name: 'Architecture',
    });

    expect(response.body).toMatchObject({
      name: 'Architecture',
      diagram: DIAGRAM,
    });
  });

  it('liste les schémas d’un projet par nom, avec leur dessin', async () => {
    await client('post', '/api/projects/1/diagrams').send({ name: 'accès' });

    const response = await client('get', '/api/projects/1/diagrams');

    expect(response.status).toBe(200);
    const listed = response.body as ProjectDiagram[];
    expect(listed.map(({ name }) => name)).toEqual(['accès', 'Architecture']);
    expect(listed[1].diagram).toEqual(DIAGRAM);
  });

  it('répond 404 pour un schéma inconnu', async () => {
    const response = await client('get', '/api/project-diagrams/99');

    expect(response.status).toBe(404);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Ce schéma n’existe pas.',
    ]);
  });

  it('crée un diagramme du type demandé, et refuse un type inconnu', async () => {
    const created = await client('post', '/api/projects/1/diagrams').send({
      name: 'Acteurs',
      mode: 'use-case',
    });
    const unknown = await client('post', '/api/projects/1/diagrams').send({
      name: 'Inconnu',
      mode: 'gantt',
    });

    expect(created.status).toBe(201);
    expect((created.body as { diagram: { mode: string } }).diagram.mode).toBe(
      'use-case',
    );
    expect(unknown.status).toBe(400);
    await client(
      'delete',
      `/api/project-diagrams/${(created.body as { id: number }).id}`,
    );
  });

  it('supprime un schéma, et les autres avec le projet', async () => {
    const removed = await client('delete', '/api/project-diagrams/2');
    await client('delete', '/api/projects/1');
    const gone = await client('get', '/api/project-diagrams/1');

    expect(removed.status).toBe(204);
    expect(gone.status).toBe(404);
  });
});
