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

interface ToolAbout {
  id: number;
  outil: string;
  presentation: string;
  modes: { nom: string; invite: string; entree: string }[];
  declinaisons: string[];
  ues: string[];
  modifie_le: string;
}

describe('Serveur MCP : création et modification d’un outil', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let toolId: number;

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

  function about(result: ToolResult): ToolAbout {
    return JSON.parse(result.content[0].text) as ToolAbout;
  }

  // Lit l'outil : ce qui le situe, et sa fiche en Markdown.
  async function read(): Promise<{ about: ToolAbout; sheet: string }> {
    const result = await call('read_tool', { tool: toolId });
    return { about: about(result), sheet: result.content[1].text };
  }

  async function snapshots(): Promise<ObjectSnapshotSummary[]> {
    return (await client('get', `/api/tools/${toolId}/snapshots`))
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

  it('crée un outil et inscrit sa création dans ses versions', async () => {
    const result = await call('create_tool', {
      outil: '  Cisco IOS  ',
      presentation: 'Terminal des routeurs Cisco.',
      fonctionnement: '## Principe\n\nOn passe d’un **mode** à l’autre.\n',
      modes: [
        { nom: 'Utilisateur', invite: 'Router>' },
        { nom: 'Privilégié', invite: 'Router#', entree: 'enable' },
      ],
      declinaisons: ['IOS'],
      ues: ['utc502'],
    });
    toolId = about(result).id;
    const tool = await read();

    expect(result.isError).toBeUndefined();
    expect(about(result)).toEqual({
      id: toolId,
      outil: 'Cisco IOS',
      presentation: 'Terminal des routeurs Cisco.',
      modes: [
        { nom: 'Utilisateur', invite: 'Router>', entree: '' },
        { nom: 'Privilégié', invite: 'Router#', entree: 'enable' },
      ],
      declinaisons: ['IOS'],
      ues: ['UTC502'],
      modifie_le: tool.about.modifie_le,
    });
    expect(tool.sheet).toContain('**mode**');
    expect(await snapshots()).toMatchObject([
      { origin: 'ai', label: 'Cisco IOS', restorable: false },
    ]);
  });

  it('refuse un doublon en donnant l’identifiant de l’outil existant, et une création invalide', async () => {
    const duplicate = await call('create_tool', { outil: 'cisco ios' });
    const unknownUe = await call('create_tool', { outil: 'git', ues: ['XXX'] });
    const withImage = await call('create_tool', {
      outil: 'git',
      fonctionnement: '![Schéma](/api/courses/1/images/1)\n',
    });
    const tools = await client('get', '/api/tools');

    expect(duplicate.isError).toBe(true);
    expect(duplicate.content[0].text).toContain(`c’est l’outil ${toolId}`);
    expect(unknownUe.isError).toBe(true);
    expect(withImage.isError).toBe(true);
    expect(tools.body).toHaveLength(1);
  });

  it('ajoute des modes et des déclinaisons sans rien retirer, garde l’état d’avant et le laisse restaurer', async () => {
    const before = await read();

    const result = await call('update_tool', {
      tool: toolId,
      modifie_le: before.about.modifie_le,
      modes: [
        { nom: 'privilégié', entree: 'enable, puis le mot de passe' },
        { nom: 'Configuration', invite: 'Router(config)#' },
      ],
      declinaisons: ['IOS-XE', 'ios'],
    });
    const after = await read();
    const [taken] = await snapshots();
    const restored = await client(
      'post',
      `/api/tools/${toolId}/snapshots/${taken.id}/restore`,
    );

    expect(result.isError).toBeUndefined();
    expect(after.about.modes).toEqual([
      { nom: 'Utilisateur', invite: 'Router>', entree: '' },
      {
        nom: 'Privilégié',
        invite: 'Router#',
        entree: 'enable, puis le mot de passe',
      },
      { nom: 'Configuration', invite: 'Router(config)#', entree: '' },
    ]);
    expect(after.about.declinaisons).toEqual(['IOS', 'IOS-XE']);
    expect(after.about.modifie_le).not.toBe(before.about.modifie_le);
    expect(about(result).modifie_le).toBe(after.about.modifie_le);
    expect(taken).toMatchObject({ origin: 'ai', restorable: true });
    expect(restored.status).toBe(200);
    expect((await read()).about.modes).toEqual(before.about.modes);
  });

  it('remplace la présentation et la fiche', async () => {
    const before = await read();

    const result = await call('update_tool', {
      tool: toolId,
      modifie_le: before.about.modifie_le,
      presentation: 'Terminal des routeurs et commutateurs Cisco.',
      fonctionnement: '## Principe\n\nNouvelle fiche.\n',
    });
    const after = await read();

    expect(result.isError).toBeUndefined();
    expect(after.about.presentation).toBe(
      'Terminal des routeurs et commutateurs Cisco.',
    );
    expect(after.sheet).toContain('Nouvelle fiche.');
    expect(after.about.modes).toEqual(before.about.modes);
  });

  it('refuse une modification si l’outil a changé depuis sa lecture, même par un seul mode', async () => {
    const before = await read();
    const tool = (await client('get', `/api/tools/${toolId}`)).body as {
      modes: { id: number; name: string }[];
    };
    const changed = await client('patch', `/api/tools/${toolId}`).send({
      modes: [
        ...tool.modes.map(({ id, name }) => ({ id, name })),
        { name: 'Interface' },
      ],
    });
    expect(changed.status).toBe(200);
    const count = (await snapshots()).length;

    const result = await call('update_tool', {
      tool: toolId,
      modifie_le: before.about.modifie_le,
      presentation: 'Autre',
    });
    const empty = await call('update_tool', {
      tool: toolId,
      modifie_le: (await read()).about.modifie_le,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('a changé depuis sa lecture');
    expect(empty.isError).toBe(true);
    expect((await read()).about.presentation).toBe(before.about.presentation);
    expect(await snapshots()).toHaveLength(count);
  });
});
