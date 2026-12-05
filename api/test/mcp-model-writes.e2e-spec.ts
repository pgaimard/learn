import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import { ProjectModelState } from '../src/projects/model/project-models.service.js';
import { ObjectSnapshotSummary } from '../src/snapshots/object-snapshots.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

interface ModelReading {
  revision: number;
  data: { id: string; name: string }[];
  entities: { id: string; name: string }[];
  alerts: unknown[];
}

const VIEW = { id: 'vue', name: 'Ventes', nodes: [], links: [] };

describe('Serveur MCP : écriture du modèle de données d’un projet', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;

  async function call(name: string, args: object = {}): Promise<ToolResult> {
    const mcp = new Client({ name: 'essai', version: '1.0.0' });
    await mcp.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { 'X-API-Key': token } },
      }),
    );
    try {
      return (await mcp.callTool({
        name,
        arguments: { ...args },
      })) as ToolResult;
    } finally {
      await mcp.close();
    }
  }

  function edit(revision: number, operations: object[]): Promise<ToolResult> {
    return call('edit_project_model', { project: 1, revision, operations });
  }

  function reading(result: ToolResult): ModelReading {
    return JSON.parse(result.content[0].text) as ModelReading;
  }

  async function stored(): Promise<ProjectModelState> {
    const response = await client('get', '/api/projects/1/model');
    return response.body as ProjectModelState;
  }

  async function versions(): Promise<ObjectSnapshotSummary[]> {
    const response = await client('get', '/api/projects/1/model/snapshots');
    return response.body as ObjectSnapshotSummary[];
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = new URL(`http://127.0.0.1:${port}/api/mcp`);
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    await client('post', '/api/projects').send({ name: 'Gestion de stock' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('ajoute une donnée et l’entité qui la porte en un appel, sur un modèle vide', async () => {
    const result = await edit(0, [
      {
        op: 'add_data',
        data: { id: 'ref', name: 'référence', type: 'text', length: 20 },
      },
      {
        op: 'add_entity',
        entity: {
          id: 'article',
          name: 'Article',
          attributes: [{ data: 'ref', identifier: true }],
        },
      },
    ]);

    expect(result.isError).toBeFalsy();
    expect(reading(result)).toMatchObject({
      revision: 1,
      data: [{ id: 'ref', name: 'référence' }],
      entities: [{ id: 'article', name: 'Article' }],
      alerts: [],
    });
    expect(reading(result)).not.toHaveProperty('views');
    expect(await versions()).toMatchObject([
      { origin: 'ai', label: 'Gestion de stock', restorable: true },
    ]);
  });

  it('n’enregistre pas de version pour une modification faite dans l’application', async () => {
    const response = await client('patch', '/api/projects/1/model').send({
      revision: 1,
      operations: [{ op: 'add_view', view: VIEW }],
    });

    expect(response.status).toBe(200);
    expect(await versions()).toHaveLength(1);
  });

  it('garde les vues de l’utilisateur quand l’IA retouche le modèle', async () => {
    const result = await edit(2, [
      { op: 'update_entity', id: 'article', changes: { name: 'Produit' } },
    ]);

    expect(reading(result)).toMatchObject({
      revision: 3,
      entities: [{ id: 'article', name: 'Produit' }],
    });
    expect((await stored()).model.views).toMatchObject([{ id: 'vue' }]);
    expect(await versions()).toHaveLength(2);
  });

  it('refuse les vues, la disposition du MLD, une révision dépassée et une opération invalide, sans rien écrire', async () => {
    const view = await edit(3, [{ op: 'remove_view', id: 'vue' }]);
    const layout = await edit(3, [
      { op: 'set_logical_layout', layout: { nodes: [], links: [] } },
    ]);
    const stale = await edit(1, [{ op: 'remove_data', id: 'ref' }]);
    const invalid = await edit(3, [
      { op: 'add_data', data: { name: 'prix', type: 'decimal' } },
      { op: 'remove_entity', id: 'inconnue' },
    ]);

    expect(view.isError).toBe(true);
    expect(view.content[0].text).toBe(
      'Les vues du MCD et la disposition du MLD ne se modifient pas par le connecteur.',
    );
    expect(layout.isError).toBe(true);
    expect(stale.isError).toBe(true);
    expect(stale.content[0].text).toContain('a changé depuis sa lecture');
    expect(invalid.isError).toBe(true);
    expect(await stored()).toMatchObject({ revision: 3 });
    expect((await stored()).model.data).toHaveLength(1);
    expect(await versions()).toHaveLength(2);
  });

  it('restaure une version depuis l’application, en gardant l’état remplacé', async () => {
    const [before] = await versions();

    const restored = await client(
      'post',
      `/api/projects/1/model/snapshots/${before.id}/restore`,
    );

    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({
      revision: 4,
      model: { entities: [{ id: 'article', name: 'Article' }] },
    });
    expect((await stored()).model.entities[0].name).toBe('Article');
    expect((await versions())[0]).toMatchObject({ origin: 'restore' });
  });

  it('refuse les versions sans session, pour un projet ou une version inconnus', async () => {
    const anonymous = await request(app.getHttpServer()).get(
      '/api/projects/1/model/snapshots',
    );
    const project = await client('get', '/api/projects/99/model/snapshots');
    const version = await client(
      'post',
      '/api/projects/1/model/snapshots/9999/restore',
    );

    expect(anonymous.status).toBe(401);
    expect(project.status).toBe(404);
    expect(version.status).toBe(404);
  });

  it('supprime les versions du modèle avec le projet', async () => {
    await client('delete', '/api/projects/1');

    const left = await app
      .get(DataSource)
      .query<{ count: string }[]>(
        "SELECT count(*) FROM object_snapshots WHERE object_type = 'project_model'",
      );

    expect(left[0].count).toBe('0');
  });
});
