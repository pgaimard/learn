import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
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

interface TermAbout {
  id: number;
  ue: string;
  type: string;
  libelle: string;
  forme_developpee: string | null;
  modifie_le: string;
}

describe('Serveur MCP : création et modification d’un terme', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let termId: number;

  async function call(name: string, args: object): Promise<ToolResult> {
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

  function about(result: ToolResult): TermAbout {
    return JSON.parse(result.content[0].text) as TermAbout;
  }

  // Lit le terme : ce qui le situe, et sa définition en Markdown.
  async function read(): Promise<{ about: TermAbout; definition: string }> {
    const result = await call('read_term', { term: termId });
    return { about: about(result), definition: result.content[1].text };
  }

  async function snapshots(): Promise<ObjectSnapshotSummary[]> {
    return (await client('get', `/api/terms/${termId}/snapshots`))
      .body as ObjectSnapshotSummary[];
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = new URL(`http://127.0.0.1:${port}/api/mcp`);
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée une définition et inscrit sa création dans ses versions', async () => {
    const result = await call('create_term', {
      ue: 'UTC502',
      type: 'definition',
      libelle: '  Processus  ',
      definition: 'Un **programme** en cours d’exécution.\n',
    });
    termId = about(result).id;
    const term = await read();

    expect(result.isError).toBeUndefined();
    expect(about(result)).toMatchObject({
      ue: 'UTC502',
      type: 'definition',
      libelle: 'Processus',
      forme_developpee: null,
      modifie_le: term.about.modifie_le,
    });
    expect(term.definition).toContain('**programme**');
    expect(await snapshots()).toMatchObject([
      { origin: 'ai', label: 'Processus', restorable: false },
    ]);
  });

  it('refuse un doublon en donnant l’identifiant du terme existant', async () => {
    const result = await call('create_term', {
      ue: 'UTC502',
      type: 'definition',
      libelle: 'processus',
      definition: 'Autre texte.',
    });
    const terms = await client('get', '/api/terms?ue=UTC502');

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`c’est le terme ${termId}`);
    expect(terms.body).toHaveLength(1);
  });

  it('refuse une création invalide', async () => {
    const withoutDefinition = await call('create_term', {
      ue: 'UTC502',
      type: 'definition',
      libelle: 'Thread',
    });
    const withoutExpandedForm = await call('create_term', {
      ue: 'UTC502',
      type: 'acronyme',
      libelle: 'PID',
    });
    const unknownUe = await call('create_term', {
      ue: 'XXX',
      type: 'acronyme',
      libelle: 'PID',
      forme_developpee: 'Process Identifier',
    });
    const withImage = await call('create_term', {
      ue: 'UTC502',
      type: 'definition',
      libelle: 'Thread',
      definition: '![Schéma](/api/terms/1/images/1)\n',
    });
    const terms = await client('get', '/api/terms?ue=UTC502');

    expect(withoutDefinition.isError).toBe(true);
    expect(withoutExpandedForm.isError).toBe(true);
    expect(unknownUe.isError).toBe(true);
    expect(withImage.isError).toBe(true);
    expect(terms.body).toHaveLength(1);
  });

  it('crée un acronyme sans définition', async () => {
    const result = await call('create_term', {
      ue: 'UTC502',
      type: 'acronyme',
      libelle: 'PID',
      forme_developpee: 'Process Identifier',
    });

    expect(result.isError).toBeUndefined();
    expect(about(result)).toMatchObject({
      type: 'acronyme',
      forme_developpee: 'Process Identifier',
    });
  });

  it('modifie la définition, garde l’état d’avant et le laisse restaurer', async () => {
    const before = await read();

    const result = await call('update_term', {
      term: termId,
      modifie_le: before.about.modifie_le,
      definition: 'Une **instance** d’un programme.\n',
    });
    const after = await read();
    const [taken] = await snapshots();
    const restored = await client(
      'post',
      `/api/terms/${termId}/snapshots/${taken.id}/restore`,
    );

    expect(result.isError).toBeUndefined();
    expect(about(result).modifie_le).toBe(after.about.modifie_le);
    expect(after.about.modifie_le).not.toBe(before.about.modifie_le);
    expect(after.definition).toContain('**instance**');
    expect(taken).toMatchObject({ origin: 'ai', restorable: true });
    expect(restored.status).toBe(200);
    expect((await read()).definition).toBe(before.definition);
  });

  it('refuse une modification si le terme a changé depuis sa lecture', async () => {
    const before = await read();
    await client('patch', `/api/terms/${termId}`).send({ label: 'Process' });
    const count = (await snapshots()).length;

    const result = await call('update_term', {
      term: termId,
      modifie_le: before.about.modifie_le,
      libelle: 'Processus lourd',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('a changé depuis sa lecture');
    expect((await read()).about.libelle).toBe('Process');
    expect(await snapshots()).toHaveLength(count);
  });

  it('refuse une modification sans rien à changer, ou vers un libellé déjà pris', async () => {
    const { about: current } = await read();

    const empty = await call('update_term', {
      term: termId,
      modifie_le: current.modifie_le,
    });
    await call('create_term', {
      ue: 'UTC502',
      type: 'definition',
      libelle: 'Thread',
      definition: 'Fil d’exécution.',
    });
    const taken = await call('update_term', {
      term: termId,
      modifie_le: current.modifie_le,
      libelle: 'thread',
    });
    const unknown = await call('update_term', {
      term: termId + 1000,
      modifie_le: current.modifie_le,
      libelle: 'Autre',
    });

    expect(empty.isError).toBe(true);
    expect(taken.isError).toBe(true);
    expect(unknown.isError).toBe(true);
    expect((await read()).about.libelle).toBe('Process');
  });
});
