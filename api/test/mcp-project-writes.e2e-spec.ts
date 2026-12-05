import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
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

interface DocumentAbout {
  id: number;
  title: string;
  revision: number;
}

describe('Serveur MCP : écriture des projets et de leurs documents', () => {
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

  function json<T>(result: ToolResult): T {
    return JSON.parse(result.content[0].text) as T;
  }

  async function markdownOf(document: number): Promise<string> {
    const read = await call('read_project_document', { document });
    return read.content[1].text;
  }

  async function versions(document: number): Promise<ObjectSnapshotSummary[]> {
    const response = await client(
      'get',
      `/api/project-notes/${document}/snapshots`,
    );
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée un projet, puis le renomme sans toucher à sa description', async () => {
    const created = await call('create_project', {
      name: '  Gestion de stock  ',
      description: 'Suivi des articles',
    });
    const renamed = await call('update_project', { project: 1, name: 'Stock' });

    expect(json(created)).toMatchObject({ id: 1, name: 'Gestion de stock' });
    expect(json(renamed)).toMatchObject({
      id: 1,
      name: 'Stock',
      description: 'Suivi des articles',
      archived: false,
    });
  });

  it('refuse un nom vide, une modification sans champ et un projet inconnu', async () => {
    const empty = await call('create_project', { name: '   ' });
    const nothing = await call('update_project', { project: 1 });
    const missing = await call('update_project', { project: 99, name: 'X' });

    expect(empty.isError).toBe(true);
    expect(nothing.isError).toBe(true);
    expect(nothing.content[0].text).toBe(
      'Indiquez au moins un champ à modifier.',
    );
    expect(missing.content[0].text).toBe('Ce projet n’existe pas.');
  });

  it('crée un document avec son texte et inscrit la création dans ses versions', async () => {
    const created = await call('create_project_document', {
      project: 1,
      title: 'Besoin',
      markdown: 'Le client suit son **stock**.\n',
    });
    const about = json<DocumentAbout>(created);

    expect(about).toMatchObject({
      id: 1,
      project: { id: 1, name: 'Stock' },
      title: 'Besoin',
    });
    expect(await markdownOf(1)).toBe('Le client suit son **stock**.\n');
    expect(await versions(1)).toMatchObject([
      { origin: 'ai', label: 'Besoin', restorable: false },
    ]);
  });

  it('remplace le texte d’un document sur la révision lue et garde l’état d’avant', async () => {
    const read = await call('read_project_document', { document: 1 });
    const { revision } = json<DocumentAbout>(read);

    const written = await call('set_project_document', {
      document: 1,
      revision,
      title: 'Besoin du client',
      markdown: 'Nouveau texte.\n',
    });

    expect(written.isError).toBeFalsy();
    expect(json<DocumentAbout>(written)).toMatchObject({
      title: 'Besoin du client',
      revision: revision + 1,
    });
    expect(await markdownOf(1)).toBe('Nouveau texte.\n');
    expect(await versions(1)).toMatchObject([
      { origin: 'ai', label: 'Besoin', restorable: true },
      { origin: 'ai', restorable: false },
    ]);
  });

  it('refuse une écriture sur une révision dépassée, un Markdown invalide ou sans champ', async () => {
    const stale = await call('set_project_document', {
      document: 1,
      revision: 1,
      markdown: 'Trop tard.\n',
    });
    const read = await call('read_project_document', { document: 1 });
    const { revision } = json<DocumentAbout>(read);
    const image = await call('set_project_document', {
      document: 1,
      revision,
      markdown: '![schéma](https://exemple.fr/image.png)\n',
    });
    const nothing = await call('set_project_document', {
      document: 1,
      revision,
    });

    expect(stale.isError).toBe(true);
    expect(stale.content[0].text).toBe(
      'Ce document a changé depuis sa lecture : relisez-le avant de le modifier.',
    );
    expect(image.isError).toBe(true);
    expect(nothing.isError).toBe(true);
    expect(await markdownOf(1)).toBe('Nouveau texte.\n');
  });

  it('restaure une version depuis l’application, en gardant l’état remplacé', async () => {
    const [before] = (await versions(1)).filter(
      (version) => version.restorable,
    );

    const restored = await client(
      'post',
      `/api/project-notes/1/snapshots/${before.id}/restore`,
    );

    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ id: 1, title: 'Besoin' });
    expect(await markdownOf(1)).toBe('Le client suit son **stock**.\n');
    expect((await versions(1))[0]).toMatchObject({
      origin: 'restore',
      label: 'Besoin du client',
      restorable: true,
    });
  });

  it('refuse les versions sans session, pour un document inconnu ou une création', async () => {
    const server = app.getHttpServer();
    const anonymous = await request(server).get(
      '/api/project-notes/1/snapshots',
    );
    const missing = await client('get', '/api/project-notes/99/snapshots');
    const creation = (await versions(1)).find((version) => !version.restorable);
    const unrestorable = await client(
      'post',
      `/api/project-notes/1/snapshots/${creation?.id}/restore`,
    );

    expect(anonymous.status).toBe(401);
    expect(missing.status).toBe(404);
    expect(unrestorable.status).toBe(400);
  });

  it('supprime les versions avec le document, et avec le projet', async () => {
    await call('create_project_document', { project: 1, title: 'Autre' });
    await client('delete', '/api/project-notes/1');
    await client('delete', '/api/projects/1');

    const left = await app
      .get(DataSource)
      .query<{ count: string }[]>(
        "SELECT count(*) FROM object_snapshots WHERE object_type = 'project_note'",
      );

    expect(left[0].count).toBe('0');
  });
});
