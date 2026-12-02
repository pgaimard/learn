import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { ProjectModelState } from '../src/projects/model/project-models.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

describe('Modèle de données d’un projet', () => {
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

  function edit(revision: number, operations: object[]): request.Test {
    return client('patch', '/api/projects/1/model').send({
      revision,
      operations,
    });
  }

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/projects/1/model',
    );

    expect(response.status).toBe(401);
  });

  it('rend un modèle vide tant que rien n’est enregistré', async () => {
    const response = await client('get', '/api/projects/1/model');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      model: {
        version: 1,
        data: [],
        entities: [],
        associations: [],
        links: [],
        views: [],
      },
      revision: 0,
      alerts: [],
    });
  });

  it('répond 404 pour un projet inconnu', async () => {
    const response = await client('get', '/api/projects/99/model');

    expect(response.status).toBe(404);
  });

  it('ajoute des données au dictionnaire et augmente la révision', async () => {
    const response = await edit(0, [
      { op: 'add_data', data: { name: 'référence', type: 'text', length: 20 } },
      { op: 'add_data', data: { name: 'quantité', type: 'integer' } },
    ]);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      model: {
        version: 1,
        data: [
          { id: 'data-1', name: 'référence', type: 'text', length: 20 },
          { id: 'data-2', name: 'quantité', type: 'integer' },
        ],
      },
      revision: 1,
    });
  });

  it('refuse une écriture faite sur une révision dépassée', async () => {
    const response = await edit(0, [
      { op: 'add_data', data: { name: 'prix', type: 'decimal' } },
    ]);

    expect(response.status).toBe(409);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Le modèle de données a changé depuis sa lecture : rechargez-le avant de le modifier.',
    ]);
  });

  it('modifie et retire une donnée', async () => {
    const response = await edit(1, [
      { op: 'update_data', id: 'data-2', changes: { required: true } },
      { op: 'remove_data', id: 'data-1' },
    ]);

    expect(response.status).toBe(200);
    expect((response.body as ProjectModelState).model.data).toEqual([
      { id: 'data-2', name: 'quantité', type: 'integer', required: true },
    ]);
    expect((response.body as ProjectModelState).revision).toBe(2);
  });

  it('refuse un lot dont une opération échoue, sans rien enregistrer', async () => {
    const response = await edit(2, [
      { op: 'add_data', data: { name: 'prix', type: 'decimal' } },
      { op: 'add_data', data: { name: 'Quantité', type: 'integer' } },
    ]);
    const read = await client('get', '/api/projects/1/model');

    expect(response.status).toBe(400);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Deux données du dictionnaire portent le nom « Quantité ».',
    ]);
    expect((read.body as ProjectModelState).revision).toBe(2);
  });

  it('refuse une entrée mal formée', async () => {
    const noOperation = await edit(2, []);
    const noRevision = await client('patch', '/api/projects/1/model').send({
      operations: [{ op: 'remove_data', id: 'data-2' }],
    });

    expect(noOperation.status).toBe(400);
    expect(noRevision.status).toBe(400);
  });

  it('complète un modèle enregistré avant le MCD, puis y ajoute une entité', async () => {
    // Document tel qu'il était stocké quand le modèle ne portait que le dictionnaire.
    await app
      .get(DataSource)
      .query(
        `UPDATE project_models SET model = '{"version":1,"data":[{"id":"data-2","name":"quantité","type":"integer"}]}'`,
      );

    const read = await client('get', '/api/projects/1/model');
    const edited = await edit(2, [
      {
        op: 'add_entity',
        entity: { name: 'Article', attributes: [{ data: 'data-2' }] },
      },
      { op: 'add_view', view: { name: 'Stock' } },
    ]);

    expect((read.body as ProjectModelState).model.entities).toEqual([]);
    expect(edited.status).toBe(200);
    expect((edited.body as ProjectModelState).model).toMatchObject({
      entities: [
        { id: 'entity-1', name: 'Article', attributes: [{ data: 'data-2' }] },
      ],
      views: [{ id: 'view-1', name: 'Stock', nodes: [], links: [] }],
    });
  });

  it('rend les alertes du modèle avec lui', async () => {
    const response = await client('get', '/api/projects/1/model');

    expect((response.body as ProjectModelState).alerts).toEqual([
      {
        code: 'entity-without-identifier',
        severity: 'error',
        message: 'L’entité « Article » n’a pas d’identifiant.',
        target: { kind: 'entity', id: 'entity-1' },
      },
    ]);
  });

  it('rend le MLD dérivé du MCD', async () => {
    const response = await client('get', '/api/projects/1/model/logical');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      tables: [
        {
          id: 'entity-1',
          name: 'Article',
          origin: 'entity',
          columns: [
            {
              id: 'data-2',
              name: 'quantité',
              data: 'data-2',
              primary: false,
              required: false,
            },
          ],
          foreignKeys: [],
        },
      ],
    });
  });

  it('enregistre la disposition du diagramme du MLD, et refuse une table inconnue', async () => {
    const layout = {
      nodes: [{ id: 'entity-1', x: 40, y: 40, width: 160, height: 70 }],
      links: [],
    };
    const saved = await edit(3, [{ op: 'set_logical_layout', layout }]);
    const refused = await edit(4, [
      {
        op: 'set_logical_layout',
        layout: { nodes: [{ ...layout.nodes[0], id: 'absente' }], links: [] },
      },
    ]);

    expect(saved.status).toBe(200);
    expect((saved.body as ProjectModelState).model.logical).toEqual(layout);
    expect(refused.status).toBe(400);
    expect((refused.body as ErrorResponse).messages.join(' ')).toContain(
      'La disposition du MLD place un élément absent du modèle : « absente ».',
    );
  });

  it('refuse le MLD sans session, et répond 404 pour un projet inconnu', async () => {
    const anonymous = await request(app.getHttpServer()).get(
      '/api/projects/1/model/logical',
    );
    const unknown = await client('get', '/api/projects/99/model/logical');

    expect(anonymous.status).toBe(401);
    expect(unknown.status).toBe(404);
  });

  it('supprime le modèle avec le projet', async () => {
    await client('delete', '/api/projects/1');

    const rows = await app
      .get(DataSource)
      .query<{ count: number }[]>(
        'SELECT count(*)::int AS count FROM project_models',
      );

    expect(rows[0].count).toBe(0);
  });
});
