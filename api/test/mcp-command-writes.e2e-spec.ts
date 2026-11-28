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

interface CommandEntry {
  id: number;
  nom: string;
  mode: string | null;
  declinaisons: string[];
  notes: string;
  options: { texte: string; description: string; declinaisons: string[] }[];
  exemples: { ligne: string; explication: string; sortie: string }[];
  ues: string[];
  modifie_le: string;
}

describe('Serveur MCP : création et modification d’une commande', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let toolId: number;
  let commandId: number;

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

  function entry(result: ToolResult): CommandEntry {
    return JSON.parse(result.content[0].text) as CommandEntry;
  }

  async function read(): Promise<CommandEntry> {
    const result = await call('read_commands', { tool: toolId });
    const commands = JSON.parse(result.content[0].text) as CommandEntry[];
    return commands.find((command) => command.id === commandId)!;
  }

  async function snapshots(): Promise<ObjectSnapshotSummary[]> {
    return (
      await client(
        'get',
        `/api/tools/${toolId}/commands/${commandId}/snapshots`,
      )
    ).body as ObjectSnapshotSummary[];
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
    const tool = await call('create_tool', {
      outil: 'Cisco IOS',
      modes: [{ nom: 'Privilégié', invite: 'Router#', entree: 'enable' }],
      declinaisons: ['IOS', 'IOS-XE'],
    });
    toolId = (JSON.parse(tool.content[0].text) as { id: number }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée une commande et inscrit sa création dans ses versions', async () => {
    const result = await call('create_command', {
      tool: toolId,
      nom: 'ping',
      description: 'Teste si une machine répond.',
      syntaxe: 'ping <adresse>',
      mode: 'privilégié',
      declinaisons: ['IOS-XE'],
      themes: ['réseau'],
      options: [{ texte: 'repeat <nombre>', declinaisons: ['IOS'] }],
      exemples: [{ ligne: 'ping 192.168.1.1', sortie: '!!!!!' }],
      ues: ['UTC502'],
    });
    commandId = entry(result).id;
    const command = await read();

    expect(result.isError).toBeUndefined();
    expect(entry(result)).toEqual(command);
    expect(command).toMatchObject({
      nom: 'ping',
      mode: 'Privilégié',
      declinaisons: ['IOS-XE'],
      options: [
        { texte: 'repeat <nombre>', description: '', declinaisons: ['IOS'] },
      ],
      exemples: [
        { ligne: 'ping 192.168.1.1', explication: '', sortie: '!!!!!' },
      ],
      ues: ['UTC502'],
    });
    expect(await snapshots()).toMatchObject([
      { origin: 'ai', label: 'ping', restorable: false },
    ]);
  });

  it('refuse un doublon en donnant l’identifiant, un mode ou une déclinaison inconnus', async () => {
    const duplicate = await call('create_command', {
      tool: toolId,
      nom: 'PING',
    });
    const unknownMode = await call('create_command', {
      tool: toolId,
      nom: 'show ip route',
      mode: 'Configuration',
    });
    const unknownVariant = await call('create_command', {
      tool: toolId,
      nom: 'show ip route',
      options: [{ texte: 'vrf <nom>', declinaisons: ['NX-OS'] }],
    });
    const unknownTool = await call('create_command', {
      tool: toolId + 1000,
      nom: 'ls',
    });
    const commands = await client('get', `/api/tools/${toolId}/commands`);

    expect(duplicate.isError).toBe(true);
    expect(duplicate.content[0].text).toContain(
      `c’est la commande ${commandId}`,
    );
    expect(unknownMode.content[0].text).toContain('update_tool');
    expect(unknownVariant.isError).toBe(true);
    expect(unknownTool.isError).toBe(true);
    expect(commands.body).toHaveLength(1);
  });

  it('modifie une commande, garde l’état d’avant et le laisse restaurer', async () => {
    const before = await read();

    const result = await call('update_command', {
      tool: toolId,
      command: commandId,
      modifie_le: before.modifie_le,
      notes: '« ! » : réponse reçue.',
      mode: null,
      exemples: [
        { ligne: 'ping 10.0.0.1', explication: 'Vers la passerelle.' },
      ],
    });
    const after = await read();
    const [taken] = await snapshots();
    const restored = await client(
      'post',
      `/api/tools/${toolId}/commands/${commandId}/snapshots/${taken.id}/restore`,
    );
    const back = await read();

    expect(result.isError).toBeUndefined();
    expect(entry(result)).toEqual(after);
    expect(after).toMatchObject({
      notes: '« ! » : réponse reçue.',
      mode: null,
      exemples: [
        {
          ligne: 'ping 10.0.0.1',
          explication: 'Vers la passerelle.',
          sortie: '',
        },
      ],
      options: before.options,
      ues: ['UTC502'],
    });
    expect(after.modifie_le).not.toBe(before.modifie_le);
    expect(taken).toMatchObject({ origin: 'ai', restorable: true });
    expect(restored.status).toBe(200);
    expect({ ...back, modifie_le: '' }).toEqual({ ...before, modifie_le: '' });
  });

  it('refuse une modification si la commande a changé depuis sa lecture, même par un seul exemple', async () => {
    const before = await read();
    const changed = await client(
      'patch',
      `/api/tools/${toolId}/commands/${commandId}`,
    ).send({ examples: [{ line: 'ping 172.16.0.1' }] });
    const count = (await snapshots()).length;

    const result = await call('update_command', {
      tool: toolId,
      command: commandId,
      modifie_le: before.modifie_le,
      notes: 'Autre',
    });
    const empty = await call('update_command', {
      tool: toolId,
      command: commandId,
      modifie_le: (await read()).modifie_le,
    });
    const unknown = await call('update_command', {
      tool: toolId,
      command: commandId + 1000,
      modifie_le: before.modifie_le,
      notes: 'Autre',
    });

    expect(changed.status).toBe(200);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('a changé depuis sa lecture');
    expect(empty.isError).toBe(true);
    expect(unknown.isError).toBe(true);
    expect((await read()).notes).toBe(before.notes);
    expect(await snapshots()).toHaveLength(count);
  });
});
