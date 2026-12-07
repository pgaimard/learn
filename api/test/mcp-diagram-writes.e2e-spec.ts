import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { Diagram } from '../src/diagrams/diagram.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import { ProjectDiagramWithProject } from '../src/projects/diagrams/project-diagrams.service.js';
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

interface DiagramReading {
  id: number;
  name: string;
  revision: number;
  mode: Diagram['mode'];
  nodes: Diagram['nodes'];
  edges: Diagram['edges'];
}

describe('Serveur MCP : schémas et diagrammes UML d’un projet', () => {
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
    return call('edit_project_diagram', { diagram: 1, revision, operations });
  }

  function reading(result: ToolResult): DiagramReading {
    return JSON.parse(result.content[0].text) as DiagramReading;
  }

  async function stored(): Promise<ProjectDiagramWithProject> {
    const response = await client('get', '/api/project-diagrams/1');
    return response.body as ProjectDiagramWithProject;
  }

  async function versions(): Promise<ObjectSnapshotSummary[]> {
    const response = await client('get', '/api/project-diagrams/1/snapshots');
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
    await client('post', '/api/projects').send({ name: 'Boutique' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée un diagramme de cas d’utilisation vide, inscrit dans ses versions', async () => {
    const result = await call('create_project_diagram', {
      project: 1,
      name: 'Commandes',
      mode: 'use-case',
    });

    expect(result.isError).toBeFalsy();
    expect(reading(result)).toMatchObject({
      id: 1,
      name: 'Commandes',
      revision: 1,
      mode: 'use-case',
      nodes: [],
      edges: [],
    });
    expect(await versions()).toMatchObject([
      { origin: 'ai', label: 'Commandes', restorable: false },
    ]);
  });

  it('pose acteur, frontière, cas et liens en un appel, et garde l’état d’avant', async () => {
    const result = await edit(1, [
      { op: 'add_node', id: 'client', shape: 'actor', text: 'Client' },
      { op: 'add_node', id: 'boutique', shape: 'system', text: 'Boutique' },
      {
        op: 'add_node',
        id: 'commander',
        shape: 'use-case',
        text: 'Passer une commande',
        parent: 'boutique',
      },
      {
        op: 'add_node',
        id: 'payer',
        shape: 'use-case',
        text: 'Payer',
        parent: 'boutique',
      },
      { op: 'add_edge', source: 'client', target: 'commander' },
      {
        op: 'add_edge',
        id: 'inclut',
        source: 'commander',
        target: 'payer',
        relation: 'include',
      },
    ]);

    expect(result.isError).toBeFalsy();
    const diagram = reading(result);
    expect(diagram.revision).toBe(2);
    expect(diagram.nodes.find((node) => node.id === 'client')).toMatchObject({
      shape: 'actor',
      width: 32,
      height: 64,
    });
    expect(diagram.nodes.find((node) => node.id === 'payer')).toMatchObject({
      parent: 'boutique',
    });
    expect(diagram.edges).toMatchObject([
      { source: 'client', target: 'commander' },
      { id: 'inclut', relation: 'include' },
    ]);
    expect(await versions()).toMatchObject([
      { origin: 'ai', restorable: true },
      { origin: 'ai', restorable: false },
    ]);
  });

  it('rend le schéma à la lecture, avec sa révision', async () => {
    const result = await call('read_project_diagram', { diagram: 1 });

    expect(reading(result)).toMatchObject({
      name: 'Commandes',
      revision: 2,
      mode: 'use-case',
    });
    expect(reading(result).nodes).toHaveLength(4);
  });

  it('refuse une révision dépassée, une forme inconnue et une nature hors de propos, sans rien écrire', async () => {
    const stale = await edit(1, [{ op: 'remove_node', id: 'payer' }]);
    const unknown = await edit(2, [{ op: 'remove_node', id: 'inconnue' }]);
    const foreign = await edit(2, [
      { op: 'add_node', shape: 'entity', text: 'Client' },
    ]);
    const misplaced = await edit(2, [
      { op: 'update_node', id: 'payer', relation: 'include' },
    ]);

    expect(stale.isError).toBe(true);
    expect(stale.content[0].text).toContain('a changé depuis sa lecture');
    expect(unknown.isError).toBe(true);
    expect(foreign.isError).toBe(true);
    expect(misplaced.isError).toBe(true);
    expect(await stored()).toMatchObject({ revision: 2 });
    expect(await versions()).toHaveLength(2);
  });

  it('n’enregistre pas de version pour un dessin fait dans l’application', async () => {
    const { diagram } = await stored();

    const response = await client('patch', '/api/project-diagrams/1').send({
      revision: 2,
      diagram,
    });

    expect(response.status).toBe(200);
    expect(await versions()).toHaveLength(2);
  });

  it('restaure une version depuis l’application, en gardant l’état remplacé', async () => {
    const [before] = await versions();

    const restored = await client(
      'post',
      `/api/project-diagrams/1/snapshots/${before.id}/restore`,
    );

    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({
      revision: 4,
      diagram: { mode: 'use-case', nodes: [], edges: [] },
    });
    expect((await versions())[0]).toMatchObject({ origin: 'restore' });
  });

  it('refuse de restaurer l’inscription de la création, et une version inconnue', async () => {
    const creation = (await versions()).at(-1);

    const first = await client(
      'post',
      `/api/project-diagrams/1/snapshots/${creation?.id}/restore`,
    );
    const missing = await client(
      'post',
      '/api/project-diagrams/1/snapshots/999/restore',
    );

    expect(first.status).toBe(400);
    expect(missing.status).toBe(404);
  });

  it('supprime les versions avec le schéma', async () => {
    const removed = await client('delete', '/api/project-diagrams/1');
    const left = await app
      .get(DataSource)
      .query<{ count: string }[]>(
        "SELECT count(*) FROM object_snapshots WHERE object_type = 'project_diagram'",
      );

    expect(removed.status).toBe(204);
    expect(left[0].count).toBe('0');
  });

  it('refuse l’accès aux versions sans session', async () => {
    const { default: request } = await import('supertest');
    const response = await request(app.getHttpServer()).get(
      '/api/project-diagrams/1/snapshots',
    );

    expect(response.status).toBe(401);
  });

  it('crée un diagramme de classes et y pose classes, membres et lien en un appel', async () => {
    const created = reading(
      await call('create_project_diagram', {
        project: 1,
        name: 'Domaine',
        mode: 'class',
      }),
    );
    const result = await call('edit_project_diagram', {
      diagram: created.id,
      revision: created.revision,
      operations: [
        {
          op: 'add_node',
          id: 'commande',
          shape: 'class',
          text: 'Commande',
          members: [
            {
              id: 'date',
              kind: 'attribute',
              name: 'date',
              visibility: 'private',
              type: 'Date',
            },
            {
              id: 'ajouter',
              kind: 'operation',
              name: 'ajouter',
              visibility: 'public',
              parameters: [{ name: 'article', type: 'Article' }],
            },
          ],
        },
        {
          op: 'add_node',
          id: 'etat',
          shape: 'class',
          text: 'Etat',
          classKind: 'enumeration',
          members: [{ id: 'ouverte', kind: 'attribute', name: 'OUVERTE' }],
        },
        {
          op: 'add_edge',
          id: 'e1',
          source: 'commande',
          target: 'etat',
          sourceMultiplicity: '0..*',
          targetMultiplicity: '1',
          targetRole: 'etat',
          navigability: 'forward',
        },
      ],
    });
    const misplaced = await call('edit_project_diagram', {
      diagram: created.id,
      revision: created.revision + 1,
      operations: [{ op: 'update_edge', id: 'e1', relation: 'include' }],
    });

    expect(created).toMatchObject({ mode: 'class', nodes: [], edges: [] });
    expect(result.isError).toBeFalsy();
    const diagram = reading(result);
    expect(diagram.revision).toBe(created.revision + 1);
    expect(diagram.nodes).toMatchObject([
      { id: 'commande', shape: 'class', height: 100 },
      { id: 'etat', classKind: 'enumeration', height: 80 },
    ]);
    expect(diagram.nodes[0].members).toHaveLength(2);
    expect(diagram.edges).toEqual([
      {
        id: 'e1',
        source: 'commande',
        target: 'etat',
        sourceMultiplicity: '0..*',
        targetMultiplicity: '1',
        targetRole: 'etat',
        navigability: 'forward',
      },
    ]);
    expect(misplaced.isError).toBe(true);
  });
});
