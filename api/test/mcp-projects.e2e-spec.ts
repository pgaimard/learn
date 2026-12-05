import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { markdownToContent } from '../src/courses/import/markdown-to-content.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { createPdf } from './create-pdf.js';
import { resetDatabase } from './reset-database.js';

const NOTE = `## Contexte

Le client veut suivre son **stock**.
`;

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

describe('Serveur MCP : lecture des projets de modélisation', () => {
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

  function json(result: ToolResult, index = 0): unknown {
    return JSON.parse(result.content[index].text);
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

    await client('post', '/api/projects').send({
      name: 'Gestion de stock',
      description: 'Suivi des articles',
    });
    await client('post', '/api/projects').send({ name: 'Bibliothèque' });
    await client('patch', '/api/projects/2').send({ archived: true });
    await client('post', '/api/projects/1/notes').send({ title: 'Besoin' });
    await client('patch', '/api/project-notes/1').send({
      content: markdownToContent(NOTE).document,
    });
    await client('post', '/api/projects/1/diagrams').send({
      name: 'Architecture',
    });
    await client('post', '/api/projects/1/folders').send({
      name: 'Client',
      parentId: null,
    });
    await client('post', '/api/projects/1/files')
      .field('folderId', '1')
      .attach('file', Buffer.from('contenu'), 'cahier.txt');
    await client('post', '/api/projects/1/files').attach(
      'file',
      createPdf('Contrat de maintenance'),
      'contrat.pdf',
    );
    await client('post', '/api/projects/1/files').attach(
      'file',
      Buffer.from([1, 2, 3]),
      'logo.png',
    );
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
    await client('post', '/api/ues/UTC502/files').attach(
      'file',
      Buffer.from('fichier d’UE'),
      'ue.txt',
    );
    await client('patch', '/api/projects/1/model').send({
      revision: 0,
      operations: [
        {
          op: 'add_data',
          data: { name: 'référence', type: 'text', length: 20 },
        },
        { op: 'add_data', data: { name: 'libellé', type: 'text', length: 80 } },
      ],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('liste les projets, archivés compris', async () => {
    const result = await call('list_projects');

    expect(json(result)).toMatchObject([
      { id: 2, name: 'Bibliothèque', archived: true },
      {
        id: 1,
        name: 'Gestion de stock',
        description: 'Suivi des articles',
        archived: false,
      },
    ]);
  });

  it('donne ce que contient un projet, sans le contenu', async () => {
    const result = await call('read_project', { project: 1 });

    expect(result.isError).toBeFalsy();
    expect(json(result)).toMatchObject({
      id: 1,
      name: 'Gestion de stock',
      documents: [{ id: 1, title: 'Besoin' }],
      diagrams: [{ id: 1, name: 'Architecture', mode: 'free' }],
      attachments: [
        { id: 1, folder: 'Client', name: 'cahier.txt', size: 7 },
        { id: 2, folder: '', name: 'contrat.pdf' },
        { id: 3, folder: '', name: 'logo.png' },
      ],
      model: { revision: 1, data: 2, entities: 0, associations: 0, alerts: 2 },
    });
  });

  it('rend un document en Markdown, avec sa révision', async () => {
    const result = await call('read_project_document', { document: 1 });

    expect(json(result)).toMatchObject({
      id: 1,
      project: { id: 1, name: 'Gestion de stock' },
      title: 'Besoin',
      losses: [],
    });
    expect((json(result) as { revision: number }).revision).toEqual(
      expect.any(Number),
    );
    expect(result.content[1].text).toBe(NOTE);
  });

  it('rend le texte d’une pièce jointe, texte ou PDF', async () => {
    const text = await call('read_project_attachment', { attachment: 1 });
    const pdf = await call('read_project_attachment', { attachment: 2 });

    expect(json(text)).toMatchObject({
      id: 1,
      project: 1,
      name: 'cahier.txt',
      length: 7,
      offset: 0,
      next: null,
    });
    expect(text.content[1].text).toBe('contenu');
    expect(pdf.content[1].text).toBe('Contrat de maintenance');
  });

  it('rend un long texte par tranches, en disant où reprendre', async () => {
    const first = await call('read_project_attachment', {
      attachment: 1,
      limit: 3,
    });
    const second = await call('read_project_attachment', {
      attachment: 1,
      offset: 3,
      limit: 10,
    });

    expect(json(first)).toMatchObject({ length: 7, offset: 0, next: 3 });
    expect(first.content[1].text).toBe('con');
    expect(json(second)).toMatchObject({ offset: 3, next: null });
    expect(second.content[1].text).toBe('tenu');
  });

  it('refuse un format sans texte, un fichier d’UE et une pièce jointe inconnue', async () => {
    const image = await call('read_project_attachment', { attachment: 3 });
    const ueFile = await call('read_project_attachment', { attachment: 4 });
    const missing = await call('read_project_attachment', { attachment: 99 });

    expect(image.isError).toBe(true);
    expect(image.content[0].text).toContain('.png');
    expect(ueFile.isError).toBe(true);
    expect(ueFile.content[0].text).toBe('Cette pièce jointe n’existe pas.');
    expect(missing.isError).toBe(true);
  });

  it('donne le dictionnaire, le MCD, la révision et les alertes, sans les vues', async () => {
    const result = await call('read_project_model', { project: 1 });
    const model = json(result) as Record<string, unknown>;

    expect(model).toMatchObject({
      revision: 1,
      data: [
        { name: 'référence', type: 'text', length: 20 },
        { name: 'libellé', type: 'text', length: 80 },
      ],
      entities: [],
      associations: [],
      links: [],
    });
    expect(model.alerts).toHaveLength(2);
    expect(model).not.toHaveProperty('views');
  });

  it('donne le MLD calculé à partir du MCD', async () => {
    const read = await client('get', '/api/projects/1/model');
    const [reference] = (read.body as { model: { data: { id: string }[] } })
      .model.data;
    await client('patch', '/api/projects/1/model').send({
      revision: 1,
      operations: [
        {
          op: 'add_entity',
          entity: {
            id: 'article',
            name: 'Article',
            attributes: [{ data: reference.id, identifier: true }],
          },
        },
      ],
    });

    const result = await call('read_project_mld', { project: 1 });

    expect(json(result)).toEqual({
      tables: [
        {
          id: 'article',
          name: 'Article',
          origin: 'entity',
          columns: [
            {
              id: reference.id,
              name: 'référence',
              data: reference.id,
              primary: true,
              required: true,
            },
          ],
          foreignKeys: [],
        },
      ],
    });
  });

  it('refuse un projet ou un document qui n’existent pas', async () => {
    const project = await call('read_project', { project: 99 });
    const model = await call('read_project_model', { project: 99 });
    const document = await call('read_project_document', { document: 99 });

    expect(project.isError).toBe(true);
    expect(project.content[0].text).toBe('Ce projet n’existe pas.');
    expect(model.isError).toBe(true);
    expect(document.isError).toBe(true);
    expect(document.content[0].text).toBe('Ce document n’existe pas.');
  });

  it('refuse l’appel sans jeton', async () => {
    const mcp = new Client({ name: 'essai', version: '1.0.0' });

    await expect(
      mcp.connect(new StreamableHTTPClientTransport(url)),
    ).rejects.toThrow();
  });
});
