import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { ObjectSnapshotSummary } from '../src/snapshots/object-snapshots.service.js';
import { CommandView } from '../src/tools/commands.service.js';
import { Tool } from '../src/tools/tool.entity.js';
import { ToolsService, ToolSummary } from '../src/tools/tools.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

// Un outil « Cisco IOS » et sa commande « ping », dont le texte change d'une version à l'autre.
function commands(version: string): string {
  return JSON.stringify([
    {
      outil: 'Cisco IOS',
      presentation: 'Terminal des routeurs.',
      modes: [
        { nom: 'Utilisateur', invite: 'Router>' },
        { nom: 'Privilégié', invite: 'Router#', entree: 'enable' },
      ],
      declinaisons: ['IOS', 'IOS-XE'],
      commandes: [
        {
          nom: 'ping',
          description: `Teste une machine, version ${version}.`,
          syntaxe: 'ping <adresse>',
          mode: 'Privilégié',
          declinaisons: ['IOS'],
          themes: ['réseau'],
          options: [
            {
              texte: 'repeat <nombre>',
              description: `Option ${version}.`,
              declinaisons: ['IOS-XE'],
            },
          ],
          exemples: [{ ligne: `ping 10.0.0.${version === 'A' ? 1 : 2}` }],
        },
      ],
    },
  ]);
}

describe('Instantanés d’un outil et d’une commande', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let tool: Tool;
  let commandId: number;

  function importVersion(version: string): request.Test {
    return client('post', '/api/command-imports').send({
      content: commands(version),
      replace: true,
    });
  }

  async function readTool(): Promise<Tool> {
    return (await client('get', `/api/tools/${tool.id}`)).body as Tool;
  }

  async function readCommand(): Promise<CommandView> {
    const all = (await client('get', `/api/tools/${tool.id}/commands`))
      .body as CommandView[];
    return all[0];
  }

  async function list(path: string): Promise<ObjectSnapshotSummary[]> {
    return (await client('get', `${path}/snapshots`))
      .body as ObjectSnapshotSummary[];
  }

  const commandPath = (): string =>
    `/api/tools/${tool.id}/commands/${commandId}`;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/ues').send({
      code: 'UTC505',
      title: 'Réseaux',
    });
    await importVersion('A');
    const tools = (await client('get', '/api/tools')).body as ToolSummary[];
    tool = (await client('get', `/api/tools/${tools[0].id}`)).body as Tool;
    commandId = (await readCommand()).id;
    await client('patch', commandPath()).send({ ueCodes: ['UTC505'] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse l’accès sans session', async () => {
    const server = request(app.getHttpServer());

    expect((await server.get(`/api/tools/${tool.id}/snapshots`)).status).toBe(
      401,
    );
    expect((await server.get(`${commandPath()}/snapshots`)).status).toBe(401);
  });

  it('garde l’état d’une commande avant son remplacement par un import', async () => {
    const replaced = await importVersion('B');
    const versions = await list(commandPath());

    expect(replaced.status).toBe(201);
    expect((await readCommand()).summary).toBe('Teste une machine, version B.');
    expect(versions).toEqual([
      {
        id: expect.any(Number) as number,
        origin: 'package',
        label: 'ping',
        createdAt: expect.any(String) as string,
        restorable: true,
      },
    ]);
    // L'outil n'est pas remplacé par un import : il n'a pas d'instantané.
    expect(await list(`/api/tools/${tool.id}`)).toEqual([]);
  });

  it('restaure une commande avec son mode, ses déclinaisons, ses options et ses UE', async () => {
    const before = await readCommand();
    const [snapshot] = await list(commandPath());

    const restored = await client(
      'post',
      `${commandPath()}/snapshots/${snapshot.id}/restore`,
    );
    const command = restored.body as CommandView;
    const current = await readTool();
    const idOf = (name: string): number | undefined =>
      current.variants.find((variant) => variant.name === name)?.id;

    expect(restored.status).toBe(200);
    expect(command).toMatchObject({
      id: before.id,
      summary: 'Teste une machine, version A.',
      modeId: current.modes.find((mode) => mode.name === 'Privilégié')?.id,
      variantIds: [idOf('IOS')],
      themes: ['réseau'],
      ueCodes: ['UTC505'],
    });
    expect(command.options).toMatchObject([
      { description: 'Option A.', variantIds: [idOf('IOS-XE')] },
    ]);
    expect(command.examples).toMatchObject([{ line: 'ping 10.0.0.1' }]);
    expect(
      (await list(commandPath())).map((version) => version.origin),
    ).toEqual(['restore', 'package']);
  });

  it('restaure un outil : ses modes reviennent, ses déclinaisons gardent leur numéro', async () => {
    const before = await readTool();
    const dataSource = app.get(DataSource);
    await dataSource.transaction((manager) =>
      app.get(ToolsService).takeSnapshot(manager, tool.id, 'ai'),
    );
    await client('patch', `/api/tools/${tool.id}`).send({
      summary: 'Présentation changée.',
      modes: [{ name: 'Configuration', prompt: 'Router(config)#' }],
    });
    const [snapshot] = await list(`/api/tools/${tool.id}`);

    const restored = await client(
      'post',
      `/api/tools/${tool.id}/snapshots/${snapshot.id}/restore`,
    );
    const after = restored.body as Tool;

    expect(restored.status).toBe(200);
    expect(after.summary).toBe('Terminal des routeurs.');
    expect(after.modes.map((mode) => mode.name)).toEqual([
      'Utilisateur',
      'Privilégié',
    ]);
    expect(after.variants.map((variant) => variant.id)).toEqual(
      before.variants.map((variant) => variant.id),
    );
    expect(
      (await list(`/api/tools/${tool.id}`)).map((version) => version.origin),
    ).toEqual(['restore', 'ai']);
  });

  it('répond 404 pour une version inconnue', async () => {
    const response = await client(
      'post',
      `${commandPath()}/snapshots/999999/restore`,
    );

    expect(response.status).toBe(404);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Cette version n’existe pas.',
    ]);
  });

  it('supprime les versions d’un outil et de ses commandes avec lui', async () => {
    await client('delete', `/api/tools/${tool.id}`);

    const rows = await app
      .get(DataSource)
      .query<object[]>('SELECT id FROM object_snapshots');

    expect(rows).toEqual([]);
  });
});
